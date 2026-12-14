// resync-skipped.cjs - Skrip Pemulihan Penjualan Terlewat (Aman & Idempoten per Tanggal)
// Pemakaian:
//   node resync-skipped.cjs L2 --date=2026-12-12 --dry-run
//   node resync-skipped.cjs L2 --date=2026-12-12
//   node resync-skipped.cjs L1 --from=2026-12-01 --to=2026-12-13 --dry-run
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const mysql = require('mysql2/promise');
const { formatMySQLDateTime, isGoldBarcode } = require('./sync-agent-unified.cjs');

function loadLocalEnv() {
    for (const candidate of [path.join(__dirname, '.env'), path.join(__dirname, '..', '.env')]) {
        if (!fs.existsSync(candidate)) continue;
        const lines = fs.readFileSync(candidate, 'utf8').split(/\r?\n/);
        for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) continue;
            const eqIdx = trimmed.indexOf('=');
            if (eqIdx <= 0) continue;
            const key = trimmed.slice(0, eqIdx).trim();
            const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
            if (key && process.env[key] === undefined) {
                process.env[key] = val;
            }
        }
    }
}

loadLocalEnv();

function todayWita() {
    return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Makassar' });
}

function parseArgs(argv) {
    const opts = { floor: 'L2', from: '', to: '', dryRun: false };
    let floorSet = false;
    for (const raw of argv) {
        const arg = String(raw || '').trim();
        if (!arg) continue;
        if (!arg.startsWith('-') && !floorSet) {
            opts.floor = arg.toUpperCase();
            floorSet = true;
        } else if (arg === '--dry-run') {
            opts.dryRun = true;
        } else if (arg.startsWith('--date=')) {
            opts.from = arg.slice(7).trim();
            opts.to = opts.from;
        } else if (arg.startsWith('--from=')) {
            opts.from = arg.slice(7).trim();
        } else if (arg.startsWith('--to=')) {
            opts.to = arg.slice(5).trim();
        }
    }
    if (opts.floor !== 'L1' && opts.floor !== 'L2') {
        throw new Error(`Lantai tidak valid: "${opts.floor}". Gunakan L1 atau L2.`);
    }
    if (!opts.from && !opts.to) {
        opts.from = todayWita();
        opts.to = opts.from;
    } else if (!opts.to) {
        opts.to = opts.from;
    } else if (!opts.from) {
        opts.from = opts.to;
    }
    const dateRe = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRe.test(opts.from) || !dateRe.test(opts.to)) {
        throw new Error(`Format tanggal harus YYYY-MM-DD (diterima: from=${opts.from}, to=${opts.to}).`);
    }
    return opts;
}

const CLI = parseArgs(process.argv.slice(2));
const STORE_ID = CLI.floor === 'L2' ? 'MELATI-ATAS' : 'MELATI-BAWAH';
const BASE_URL = String(
    process.env.INVENTORY_API_BASE_URL ||
    process.env.SYNC_API_BASE_URL ||
    'https://asia-southeast2-sistem-antrian-76aa8.cloudfunctions.net'
).replace(/\/+$/, '');
const WEBHOOK_SALES_URL = `${BASE_URL}/syncDesktopSales`;
const SYNC_API_KEY = String(process.env.INVENTORY_SYNC_API_KEY || process.env.SYNC_API_KEY || '').trim();

if (!CLI.dryRun && !SYNC_API_KEY) {
    console.error('[FATAL] SYNC_API_KEY / INVENTORY_SYNC_API_KEY belum diset di environment atau .env!');
    process.exit(1);
}

const DB_CONFIG = {
    host: process.env.DB_HOST || '192.168.18.180',
    port: parseInt(process.env.DB_PORT, 10) || 3307,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '123',
    database: CLI.floor === 'L2' ? 'core_dbtokomasmelatiatas' : 'core_dbtokomasmelatibawah',
    insecureAuth: true,
    dateStrings: true,
};

async function fetchPegawaiMap(connection, rows) {
    const empIds = [...new Set(rows.map(r => String(r.id_pegawai || '').trim()).filter(Boolean))];
    const map = new Map();
    if (empIds.length === 0) return map;
    const placeholders = empIds.map(() => '?').join(',');
    const [empRows] = await connection.execute(
        `SELECT TRIM(\`Nomor Identitas Pegawai\`) AS emp_id, MAX(\`Nama Pegawai\`) AS nama
         FROM tblpegawai
         WHERE TRIM(\`Nomor Identitas Pegawai\`) IN (${placeholders})
         GROUP BY TRIM(\`Nomor Identitas Pegawai\`)`,
        empIds
    );
    for (const r of empRows) {
        if (r.emp_id && r.nama) map.set(r.emp_id, r.nama);
    }
    return map;
}

// Jika serviceAccountKey.json tersedia secara lokal, saring hanya item yang benar-benar belum ada di syncDailyStats
async function loadAlreadySyncedKeys(floor, dates) {
    const saPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH
        ? path.resolve(__dirname, process.env.FIREBASE_SERVICE_ACCOUNT_PATH)
        : path.join(__dirname, 'serviceAccountKey.json');
    if (!fs.existsSync(saPath)) return null;

    let admin;
    for (const mod of ['firebase-admin', path.join(__dirname, '..', 'functions', 'node_modules', 'firebase-admin')]) {
        try {
            admin = require(mod);
            break;
        } catch (e) {}
    }
    if (!admin) return null;

    const app = admin.apps.length
        ? admin.app()
        : admin.initializeApp({ credential: admin.credential.cert(require(saPath)) });
    const db = app.firestore();
    try {
        const refs = dates.map(d => db.collection('floors').doc(floor).collection('syncDailyStats').doc(d));
        const snaps = refs.length ? await db.getAll(...refs) : [];
        const synced = new Set();
        for (const snap of snaps) {
            if (!snap.exists) continue;
            for (const item of snap.data()?.items || []) {
                if (item?.status === 'voided') continue;
                const bc = String(item?.barcode || '').trim().toUpperCase();
                const inv = String(item?.invoice_no || '').trim().toUpperCase();
                if (bc) synced.add(`${bc}|${inv}`);
            }
        }
        return synced;
    } finally {
        try { await db.terminate(); } catch (e) {}
        try { await app.delete(); } catch (e) {}
    }
}

async function run() {
    console.log(`[RESYNC] Lantai: ${CLI.floor} (${STORE_ID}) | Rentang: ${CLI.from} s/d ${CLI.to}`);
    console.log(`[RESYNC] Mode  : ${CLI.dryRun ? 'SIMULASI (DRY-RUN)' : 'PRODUKSI (KIRIM KE CLOUD FUNCTION IDEMPOTEN)'}`);

    let connection;
    try {
        connection = await mysql.createConnection(DB_CONFIG);
        const [rows] = await connection.execute(
            `SELECT
                h.\`Primary\` AS id,
                h.\`No Penjualan\` AS no_faktur,
                h.\`Tanggal\` AS tgl_penjualan,
                h.\`Jam\` AS jam_penjualan,
                h.\`ID Pegawai\` AS id_pegawai,
                d.\`Primary\` AS item_primary,
                TRIM(d.\`ID Barang\`) AS barcode
             FROM tblpenjualan h
             JOIN tblpenjualanitem d ON h.\`Primary\` = d.\`PrimaryTransaksi\`
             WHERE h.\`Tanggal\` BETWEEN ? AND ?
             ORDER BY h.\`Primary\` ASC, d.\`Primary\` ASC`,
            [CLI.from, CLI.to]
        );

        const goldRows = rows.filter(r => isGoldBarcode(r.barcode));
        const uniqueDates = [...new Set(goldRows.map(r => String(r.tgl_penjualan).split(' ')[0]))];
        console.log(`[POS] Total item emas pada rentang ini: ${goldRows.length} pcs (${uniqueDates.length} hari).`);

        const syncedKeys = await loadAlreadySyncedKeys(CLI.floor, uniqueDates);
        const targetRows = syncedKeys
            ? goldRows.filter(r => !syncedKeys.has(`${r.barcode.trim().toUpperCase()}|${String(r.no_faktur || '').trim().toUpperCase()}`))
            : goldRows;

        if (syncedKeys) {
            console.log(`[DIFF FIRESTORE] Ditemukan ${targetRows.length} pcs belum tercatat di syncDailyStats.`);
        } else {
            console.log(`[INFO] serviceAccountKey.json tidak dipakai; seluruh ${targetRows.length} pcs akan dikirim aman ke endpoint idempoten.`);
        }

        if (targetRows.length === 0) {
            console.log('[OK] Tidak ada barcode yang terlewat.');
            return;
        }

        const pegawaiMap = await fetchPegawaiMap(connection, targetRows);
        if (syncedKeys || targetRows.length <= 50) {
            console.log('\n=== DAFTAR BARANG YANG AKAN DIPULIHKAN ===');
            targetRows.forEach((item, idx) => {
                const sales = pegawaiMap.get(String(item.id_pegawai || '').trim()) || item.id_pegawai || 'Unknown Sales';
                console.log(`${idx + 1}. [${item.tgl_penjualan}] TX#${item.id} | ${item.no_faktur} | ${item.barcode.toUpperCase()} | ${sales}`);
            });
            console.log('=========================================\n');
        }

        if (CLI.dryRun) {
            console.log('[DRY-RUN] Simulasi selesai. Tidak ada data yang dikirim.');
            return;
        }

        const CHUNK_SIZE = 100;
        let totalMatched = 0;
        let totalDisc = 0;
        let totalIgnored = 0;
        let totalSkippedDup = 0;

        for (let i = 0; i < targetRows.length; i += CHUNK_SIZE) {
            const chunk = targetRows.slice(i, i + CHUNK_SIZE);
            const payload = {
                store_id: STORE_ID,
                is_test_payload: false,
                synced_at: new Date().toISOString(),
                sales_data: chunk.map(row => ({
                    desktop_item_id: row.id,
                    invoice_no: row.no_faktur,
                    barcode: row.barcode.trim().toUpperCase(),
                    tanggal_penjualan: formatMySQLDateTime(row.tgl_penjualan, row.jam_penjualan),
                    nama_sales: pegawaiMap.get(String(row.id_pegawai || '').trim()) || row.id_pegawai || 'Unknown Sales',
                })),
            };

            const res = await axios.post(WEBHOOK_SALES_URL, payload, {
                headers: { 'Content-Type': 'application/json', 'x-api-key': SYNC_API_KEY },
                family: 4,
                timeout: 30000,
            });
            const st = res.data?.stats || {};
            totalMatched += st.matched || 0;
            totalDisc += st.discrepancy || 0;
            totalIgnored += st.ignored || 0;
            totalSkippedDup += st.skippedDuplicates || 0;
            console.log(`[CHUNK ${Math.floor(i / CHUNK_SIZE) + 1}] HTTP ${res.status} ->`, JSON.stringify(st));
        }

        console.log(`[SUCCESS] Pemulihan selesai: matched=${totalMatched}, discrepancy=${totalDisc}, ignored=${totalIgnored}, skippedDuplicates=${totalSkippedDup}`);
    } catch (e) {
        const msg = e?.response ? `HTTP ${e.response.status}: ${JSON.stringify(e.response.data)}` : e.message;
        console.error('[CRITICAL ERROR] Proses pemulihan gagal:', msg);
        process.exitCode = 1;
    } finally {
        if (connection) await connection.end();
    }
}

run();
