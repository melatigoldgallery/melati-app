// sync-agent-unified.cjs - Unified Inventory (Firebase) & Membercard (Laravel) Sync Agent (NSSM Daemon L1/L2)
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const mysql = require('mysql2/promise');

const GOLD_PREFIX_REGEX = /^(C|K|L|A|G|S|Z|V|B|HL|KL|BL)/i;
const DEFAULT_INVENTORY_BASE_URL = 'https://asia-southeast2-sistem-antrian-76aa8.cloudfunctions.net';
const DEFAULT_MEMBER_API_URL = 'https://melatigoldshop.id/api/v1/sync/transactions';
const POLL_INTERVAL_MS = 30000;
const CATCHUP_DELAY_MS = 2000;
const HTTP_TIMEOUT_MS = 30000;
const SALES_BATCH_LIMIT = 50;
const VOID_BATCH_LIMIT = 50;
const GAP_TTL_MS = 5 * 60 * 1000; // Tahan maksimal 5 menit untuk header kosong/parsial sebelum dianggap orphan
const UNSEEN_GAP_TTL_MS = 60 * 1000; // Tahan maksimal 60 detik untuk nomor urut Primary yang lompat (transaksi InnoDB belum commit)
const INV_ITEM_LOOKBACK_SPAN = 200; // Cek ulang 200 ID item terakhir secara lokal (PRIMARY KEY) untuk menangkap item telat commit
const MEMBER_TX_LOOKBACK_SPAN = 50; // Cek ulang 50 ID transaksi terakhir secara lokal untuk menangkap faktur telat commit
const MAX_RECENT_ITEM_IDS = 2000;
const MAX_RECENT_TX_IDS = 500;
const MAX_FAILED_LOG_ENTRIES = 500;

// ==========================================
// 1. ENV & CLI PARSING
// ==========================================

function loadLocalEnv(baseDir = __dirname) {
    for (const candidate of [path.join(baseDir, '.env'), path.join(baseDir, '..', '.env')]) {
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

function parseCliArgs(argv = process.argv.slice(2)) {
    const opts = {
        floor: 'L1',
        testMode: false,
        testTxId: null,
        dryRun: false,
        once: false,
        only: null, // 'inventory' | 'member' | null
    };
    let floorSet = false;

    for (let i = 0; i < argv.length; i++) {
        const arg = String(argv[i] || '').trim();
        if (!arg) continue;
        if (!arg.startsWith('-') && !floorSet) {
            opts.floor = arg.toUpperCase();
            floorSet = true;
        } else if (arg === '--test') {
            opts.testMode = true;
        } else if (arg === '--dry-run') {
            opts.dryRun = true;
        } else if (arg === '--once') {
            opts.once = true;
        } else if (arg.startsWith('--tx=')) {
            opts.testMode = true;
            opts.testTxId = Number(arg.slice(5)) || null;
        } else if (arg === '--tx' && argv[i + 1]) {
            opts.testMode = true;
            opts.testTxId = Number(argv[++i]) || null;
        } else if (arg.startsWith('--only=')) {
            opts.only = arg.slice(7).toLowerCase();
        } else if (arg === '--only' && argv[i + 1]) {
            opts.only = String(argv[++i]).toLowerCase();
        }
    }

    if (opts.floor !== 'L1' && opts.floor !== 'L2') {
        throw new Error(`Argumen lantai tidak valid: "${opts.floor}". Gunakan "L1" (Bawah) atau "L2" (Atas).`);
    }
    if (opts.only && opts.only !== 'inventory' && opts.only !== 'member') {
        throw new Error(`Argumen --only tidak valid: "${opts.only}". Gunakan "inventory" atau "member".`);
    }

    return opts;
}

// ==========================================
// 2. PURE FORMATTING & PAYLOAD HELPERS
// ==========================================

function getLocalTzOffset(date = new Date()) {
    const tzOffset = -date.getTimezoneOffset();
    const diff = tzOffset >= 0 ? '+' : '-';
    const pad = (num) => String(num).padStart(2, '0');
    return `${diff}${pad(Math.floor(Math.abs(tzOffset) / 60))}:${pad(Math.abs(tzOffset) % 60)}`;
}

function getLocalISOString(date = new Date()) {
    const pad = (num) => String(num).padStart(2, '0');
    const padMs = (num) => String(num).padStart(3, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
        `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${padMs(date.getMilliseconds())}` +
        getLocalTzOffset(date);
}

function extractMySQLDateAndTime(tanggal, jam) {
    const pad = (num) => String(num).padStart(2, '0');
    let datePart = '';
    if (tanggal instanceof Date && !isNaN(tanggal.getTime())) {
        datePart = `${tanggal.getFullYear()}-${pad(tanggal.getMonth() + 1)}-${pad(tanggal.getDate())}`;
    } else if (tanggal) {
        datePart = String(tanggal).trim().split(/\s+/)[0];
    }

    let timePart = '00:00:00';
    if (jam instanceof Date && !isNaN(jam.getTime())) {
        timePart = `${pad(jam.getHours())}:${pad(jam.getMinutes())}:${pad(jam.getSeconds())}`;
    } else if (jam) {
        const parts = String(jam).trim().split(/\s+/);
        // Kolom `Jam` POS bertipe DATETIME ("YYYY-MM-DD HH:mm:ss"), ambil bagian waktunya saja
        timePart = parts.length > 1 ? parts[1] : parts[0];
    }

    return { datePart, timePart };
}

// Kontrak Inventory Firebase: selalu YYYY-MM-DDTHH:mm:ss+08:00 agar Cloud Function & Dashboard WITA tidak salah tafsir UTC
function formatMySQLDateTime(tanggal, jam, tzOffset = getLocalTzOffset()) {
    const { datePart, timePart } = extractMySQLDateAndTime(tanggal, jam);
    return `${datePart}T${timePart}${tzOffset}`;
}

// Kontrak Membercard Laravel: selalu YYYY-MM-DD HH:mm:ss (aman untuk Carbon::parse meski `Jam` bertipe DATETIME)
function formatMemberDateTime(tanggal, jam) {
    const { datePart, timePart } = extractMySQLDateAndTime(tanggal, jam);
    return `${datePart} ${timePart}`.trim();
}

// Kontrak Membercard Laravel: nomor HP 628xxx
function formatPhoneNumber(phone) {
    if (!phone) return '';
    const cleaned = String(phone).replace(/[^0-9]/g, '');
    if (cleaned.startsWith('0')) return '62' + cleaned.slice(1);
    if (cleaned.startsWith('8')) return '62' + cleaned;
    return cleaned;
}

// Kontrak Membercard Laravel: tanggal lahir valid atau null
function formatBirthDate(rawDate) {
    if (!rawDate) return null;
    if (typeof rawDate === 'string') {
        const trimmed = rawDate.trim();
        if (!trimmed || trimmed === '0000-00-00' || trimmed.startsWith('0000')) return null;
        return trimmed;
    }
    if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
        return rawDate.toISOString().split('T')[0];
    }
    return null;
}

function isGoldBarcode(barcode) {
    return Boolean(barcode && GOLD_PREFIX_REGEX.test(String(barcode).trim()));
}

function resolveNamaSales(idPegawai, pegawaiMap) {
    const empId = String(idPegawai || '').trim();
    if (empId && pegawaiMap && pegawaiMap.has(empId)) {
        return pegawaiMap.get(empId);
    }
    return empId || 'Unknown Sales';
}

function buildInventorySalesPayload({ storeId, isTestMode, rows, pegawaiMap, syncedAt = new Date().toISOString() }) {
    const validRows = rows.filter(row => isGoldBarcode(row.kode_barcode));
    return {
        store_id: storeId,
        is_test_payload: Boolean(isTestMode),
        synced_at: syncedAt,
        sales_data: validRows.map(row => ({
            desktop_item_id: row.id,
            invoice_no: row.no_faktur,
            barcode: String(row.kode_barcode).trim().toUpperCase(),
            tanggal_penjualan: formatMySQLDateTime(row.tgl_transaksi, row.jam_transaksi),
            nama_sales: resolveNamaSales(row.id_pegawai, pegawaiMap),
        })),
    };
}

function buildInventoryVoidPayload({ storeId, rows, syncedAt = new Date().toISOString() }) {
    const validRows = rows.filter(row => isGoldBarcode(row.kode_barcode));
    return {
        store_id: storeId,
        synced_at: syncedAt,
        void_data: validRows.map(row => ({
            void_item_id: row.id,
            invoice_no: row.no_faktur,
            barcode: String(row.kode_barcode).trim().toUpperCase(),
            tanggal_void: formatMySQLDateTime(row.tgl_hapus, row.jam_hapus),
            dihapus_oleh: row.dihapus_oleh || 'Unknown Admin',
        })),
    };
}

function countHeaderBarcodes(headerBarcodesRaw) {
    if (!headerBarcodesRaw) return 0;
    return String(headerBarcodesRaw)
        .split(',')
        .map(s => s.trim())
        .filter(Boolean).length;
}

function isHeaderIncomplete(header) {
    const itemCnt = Number(header.item_cnt || 0);
    if (itemCnt <= 0) return { incomplete: true, reason: 'empty' };

    const expectedCnt = countHeaderBarcodes(header.header_barcodes);
    if (expectedCnt > 0 && itemCnt < expectedCnt) {
        return { incomplete: true, reason: `partial_items(${itemCnt}/${expectedCnt})` };
    }

    const headerTotal = Number(header.header_total || 0);
    const itemsTotal = Number(header.items_total || 0);
    if (headerTotal > 0 && Math.abs(headerTotal - itemsTotal) > 1) {
        return { incomplete: true, reason: `total_mismatch(${itemsTotal}/${headerTotal})` };
    }

    return { incomplete: false, reason: null };
}

function detectUnseenGaps(lastId, presentIds, maxId, hasTodayRow) {
    if (!hasTodayRow || maxId <= lastId) return [];
    // Hanya cek loncatan nomor urut wajar agar tidak tertahan saat gap historis besar / cold start
    if (maxId - lastId > SALES_BATCH_LIMIT) return [];
    const presentSet = presentIds instanceof Set ? presentIds : new Set(presentIds);
    const gaps = [];
    for (let id = lastId + 1; id < maxId; id++) {
        if (!presentSet.has(id)) {
            gaps.push({ id, is_past_day: 0, kind: 'unseen', reason: 'uncommitted_or_deleted' });
        }
    }
    return gaps;
}

function buildMemberSalesPayload({ storeId, floorId, rows, syncedAt = new Date().toISOString() }) {
    const transactionsMap = {};
    for (const row of rows) {
        if (!transactionsMap[row.no_faktur]) {
            const expectedItemCount = countHeaderBarcodes(row.header_barcodes);
            transactionsMap[row.no_faktur] = {
                desktop_transaction_id: row.id,
                invoice_no: row.no_faktur,
                transaction_date: formatMemberDateTime(row.tgl_transaksi, row.jam_transaksi),
                customer_local_id: row.customer_local_id,
                customer_name: row.nama_pelanggan,
                customer_code: row.kode_pelanggan,
                customer_barcode: row.kode_pelanggan,
                customer_birth_date: formatBirthDate(row.tgl_lahir),
                customer_identity_no: row.no_identitas,
                customer_phone: formatPhoneNumber(row.no_telp),
                total_amount: Number(row.total_belanja),
                ...(expectedItemCount > 0 ? { expected_item_count: expectedItemCount } : {}),
                items: [],
            };
        }
        transactionsMap[row.no_faktur].items.push({
            item_code: row.kode_barcode,
            item_name: row.nama_barang || 'Emas/Perhiasan',
            weight_gram: Number(row.berat) || 0,
            unit_price: Number(row.harga_satuan) || 0,
            subtotal: Number(row.subtotal) || 0,
        });
    }

    const transactions = Object.values(transactionsMap);
    return {
        store_id: storeId,
        floor_id: floorId,
        synced_at: syncedAt,
        batch_size: transactions.length,
        transactions,
    };
}

// Tentukan batas aman watermark dengan proteksi header kosong/parsial + unseen InnoDB gap + TTL agar tidak deadlock
function resolveSafeGapBound(
    pendingHeaders,
    maxId,
    gapTracker,
    nowMs = Date.now(),
    gapTtlMs = GAP_TTL_MS,
    unseenGapTtlMs = UNSEEN_GAP_TTL_MS
) {
    const skippedOrphanIds = [];
    let safeMaxId = maxId;
    let blockedById = null;
    let blockedReason = null;
    let waitedMs = 0;

    const sorted = [...(pendingHeaders || [])].sort((a, b) => Number(a.id) - Number(b.id));

    for (const pending of sorted) {
        const pid = Number(pending.id);
        if (!Number.isFinite(pid)) continue;

        if (pending.is_past_day) {
            skippedOrphanIds.push(pid);
            gapTracker.delete(pid);
            continue;
        }

        const ttl = pending.kind === 'unseen' ? unseenGapTtlMs : gapTtlMs;
        if (!gapTracker.has(pid)) {
            gapTracker.set(pid, nowMs);
        }
        const elapsed = nowMs - gapTracker.get(pid);
        if (elapsed < ttl) {
            safeMaxId = pid - 1;
            blockedById = pid;
            blockedReason = pending.reason || pending.kind || 'incomplete';
            waitedMs = elapsed;
            break;
        }

        skippedOrphanIds.push(pid);
        gapTracker.delete(pid);
    }

    // Bersihkan tracker lama agar Map tidak membesar tanpa batas
    const pruneThresholdMs = Math.max(gapTtlMs, unseenGapTtlMs) * 4;
    for (const [trackedId, firstSeenMs] of gapTracker.entries()) {
        if (nowMs - firstSeenMs > pruneThresholdMs) {
            gapTracker.delete(trackedId);
        }
    }

    return { safeMaxId, blockedById, blockedReason, waitedMs, skippedOrphanIds };
}

// ==========================================
// 3. ATOMIC STATE & FAILED-INVOICE STORAGE
// ==========================================

function resolveStateDir(baseDir = __dirname, rawEnvDir = process.env.STATE_DIR) {
    const trimmed = String(rawEnvDir || '').trim();
    return trimmed ? path.resolve(baseDir, trimmed) : baseDir;
}

function writeJsonAtomic(file, data) {
    const dir = path.dirname(file);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmpFile = `${file}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2));
    fs.renameSync(tmpFile, file);
}

function mergeRecentIds(existingIds, newIds, maxLen) {
    const seen = new Set();
    const merged = [];
    for (const raw of [...(existingIds || []), ...(newIds || [])]) {
        const n = Number(raw);
        if (!Number.isFinite(n) || n <= 0 || seen.has(n)) continue;
        seen.add(n);
        merged.push(n);
    }
    return merged.length > maxLen ? merged.slice(-maxLen) : merged;
}

function readWatermarkState(file, legacyFallbackFiles = null) {
    const fallbacks = Array.isArray(legacyFallbackFiles)
        ? legacyFallbackFiles.filter(Boolean)
        : [legacyFallbackFiles].filter(Boolean);
    const candidates = [file, ...fallbacks.filter(f => f !== file)];
    for (const candidate of candidates) {
        if (!fs.existsSync(candidate)) continue;
        try {
            const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
            if (typeof parsed.last_id === 'number' && Number.isFinite(parsed.last_id)) {
                return {
                    lastId: parsed.last_id,
                    lastItemId: typeof parsed.last_item_id === 'number' && Number.isFinite(parsed.last_item_id) ? parsed.last_item_id : 0,
                    recentItemIds: Array.isArray(parsed.recent_item_ids) ? parsed.recent_item_ids.map(Number).filter(Number.isFinite) : [],
                    recentTxIds: Array.isArray(parsed.recent_tx_ids) ? parsed.recent_tx_ids.map(Number).filter(Number.isFinite) : [],
                    fromLegacy: candidate !== file,
                    sourceFile: candidate,
                };
            }
        } catch (e) {
            console.warn(`[WARN] Gagal membaca state ${path.basename(candidate)}:`, e.message);
        }
    }
    return { lastId: null, lastItemId: 0, recentItemIds: [], recentTxIds: [], fromLegacy: false, sourceFile: null };
}

function readWatermark(file, legacyFallbackFile = null) {
    const state = readWatermarkState(file, legacyFallbackFile);
    return { lastId: state.lastId, fromLegacy: state.fromLegacy };
}

function saveWatermark(file, lastId, meta, extras = {}) {
    writeJsonAtomic(file, {
        ...meta,
        last_id: lastId,
        ...(extras.lastItemId !== undefined ? { last_item_id: extras.lastItemId } : {}),
        ...(extras.recentItemIds !== undefined ? { recent_item_ids: extras.recentItemIds } : {}),
        ...(extras.recentTxIds !== undefined ? { recent_tx_ids: extras.recentTxIds } : {}),
        updated_at: getLocalISOString(new Date()),
    });
}

function recordFailedInvoices(failedFile, storeId, failedInvoices) {
    if (!Array.isArray(failedInvoices) || failedInvoices.length === 0) return;
    let existing = [];
    if (fs.existsSync(failedFile)) {
        try {
            const parsed = JSON.parse(fs.readFileSync(failedFile, 'utf8'));
            if (Array.isArray(parsed)) existing = parsed;
        } catch (e) {
            existing = [];
        }
    }
    const loggedAt = new Date().toISOString();
    for (const item of failedInvoices) {
        existing.push({ ...item, store_id: storeId, logged_at: loggedAt });
    }
    writeJsonAtomic(failedFile, existing.slice(-MAX_FAILED_LOG_ENTRIES));
}

// ==========================================
// 4. DATABASE ACCESS LAYER
// ==========================================

let cachedCustomerTable = null;
async function resolveCustomerTable(pool) {
    if (cachedCustomerTable) return cachedCustomerTable;
    try {
        const [rows] = await pool.execute("SHOW TABLES LIKE 'tblmasterpelanggan'");
        if (rows.length > 0) {
            cachedCustomerTable = 'tblmasterpelanggan';
            return cachedCustomerTable;
        }
    } catch (e) {
        // Fallback ke tblpelanggan
    }
    cachedCustomerTable = 'tblpelanggan';
    return cachedCustomerTable;
}

async function initWatermarkColdStart(pool, tableName, dateColumn, label) {
    console.log(`[COLD START ${label}] State belum ada. Menghitung watermark hari ini...`);
    try {
        const [minRows] = await pool.execute(
            `SELECT MIN(\`Primary\`) AS start_id FROM \`${tableName}\` WHERE \`${dateColumn}\` = CURDATE();`
        );
        if (minRows[0] && minRows[0].start_id !== null) {
            const initialId = Math.max(0, Number(minRows[0].start_id) - 1);
            console.log(`[COLD START ${label}] Transaksi hari ini ditemukan. Watermark awal: ${initialId}`);
            return initialId;
        }
        const [maxRows] = await pool.execute(`SELECT MAX(\`Primary\`) AS start_id FROM \`${tableName}\`;`);
        const initialId = (maxRows[0] && maxRows[0].start_id !== null) ? Number(maxRows[0].start_id) : 0;
        console.log(`[COLD START ${label}] Belum ada data hari ini. Watermark awal diset ke MAX: ${initialId}`);
        return initialId;
    } catch (e) {
        console.error(`[COLD START ${label}] Gagal inisialisasi, fallback ke 0:`, e.message);
        return 0;
    }
}

async function getOrInitWatermarkState(pool, { file, legacyFile = null, table, dateColumn, label, meta, dryRun }) {
    const state = readWatermarkState(file, legacyFile);
    if (state.lastId !== null) {
        if (state.fromLegacy && !dryRun) {
            saveWatermark(file, state.lastId, meta, {
                ...(state.lastItemId > 0 ? { lastItemId: state.lastItemId } : {}),
                ...(state.recentItemIds.length > 0 ? { recentItemIds: state.recentItemIds } : {}),
                ...(state.recentTxIds.length > 0 ? { recentTxIds: state.recentTxIds } : {}),
            });
            console.log(`[MIGRATE ${label}] Watermark ${state.lastId} disalin dari ${state.sourceFile} ke ${file}`);
        }
        return state;
    }
    const initialId = await initWatermarkColdStart(pool, table, dateColumn, label);
    const nextState = { lastId: initialId, lastItemId: 0, recentItemIds: [], recentTxIds: [], fromLegacy: false };
    if (!dryRun) {
        saveWatermark(file, initialId, meta);
    }
    return nextState;
}

async function getOrInitWatermark(pool, opts) {
    const state = await getOrInitWatermarkState(pool, opts);
    return state.lastId;
}

async function ensureInventoryLookbackBaseline(pool, invState, ctx) {
    if (invState.lastItemId > 0 || invState.lastId <= 0) return invState;
    const [rows] = await pool.execute(
        `SELECT \`Primary\` AS item_id
         FROM tblpenjualanitem
         WHERE \`PrimaryTransaksi\` <= ?
         ORDER BY \`Primary\` DESC
         LIMIT ${INV_ITEM_LOOKBACK_SPAN};`,
        [invState.lastId]
    );
    const ids = rows.map(r => Number(r.item_id)).filter(Number.isFinite).reverse();
    invState.lastItemId = ids.length > 0 ? ids[ids.length - 1] : 0;
    invState.recentItemIds = mergeRecentIds(invState.recentItemIds, ids, MAX_RECENT_ITEM_IDS);
    if (!ctx.dryRun && invState.lastItemId > 0) {
        saveWatermark(ctx.invStateFile, invState.lastId, ctx.stateMeta, {
            lastItemId: invState.lastItemId,
            recentItemIds: invState.recentItemIds,
        });
    }
    return invState;
}

async function ensureMemberLookbackBaseline(pool, memberState, ctx) {
    if (memberState.recentTxIds.length > 0 || memberState.lastId <= 0) return memberState;
    const [rows] = await pool.execute(
        `SELECT \`Primary\` AS id
         FROM tblpenjualan
         WHERE \`Primary\` <= ?
         ORDER BY \`Primary\` DESC
         LIMIT ${MEMBER_TX_LOOKBACK_SPAN};`,
        [memberState.lastId]
    );
    const ids = rows.map(r => Number(r.id)).filter(Number.isFinite).reverse();
    memberState.recentTxIds = mergeRecentIds(memberState.recentTxIds, ids, MAX_RECENT_TX_IDS);
    if (!ctx.dryRun && ids.length > 0) {
        saveWatermark(ctx.memberStateFile, memberState.lastId, ctx.stateMeta, {
            recentTxIds: memberState.recentTxIds,
        });
    }
    return memberState;
}

// Lookup tblpegawai terpisah agar tidak pernah menggandakan baris tblpenjualanitem
async function fetchPegawaiMap(pool, rows) {
    const empIds = [...new Set(
        rows.map(r => String(r.id_pegawai || '').trim()).filter(Boolean)
    )];
    const map = new Map();
    if (empIds.length === 0) return map;

    const placeholders = empIds.map(() => '?').join(',');
    const [empRows] = await pool.execute(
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

async function fetchSalesRowsByIds(pool, ids) {
    const custTable = await resolveCustomerTable(pool);
    const placeholders = ids.map(() => '?').join(',');
    const [rows] = await pool.execute(
        `SELECT
            h.\`Primary\` AS id,
            h.\`No Penjualan\` AS no_faktur,
            h.\`Tanggal\` AS tgl_transaksi,
            h.\`Jam\` AS jam_transaksi,
            h.\`ID Pegawai\` AS id_pegawai,
            h.\`ID Barang\` AS header_barcodes,
            h.\`PrimaryPelanggan\` AS customer_local_id,
            COALESCE(NULLIF(h.\`No HP Pelanggan\`, ''), p.\`Telp\`, '') AS no_telp,
            COALESCE(p.\`Nama Pelanggan\`, 'Guest/Non-Member') AS nama_pelanggan,
            COALESCE(p.\`Kode Barcode\`, '') AS kode_pelanggan,
            COALESCE(p.\`Tanggal Lahir\`, '') AS tgl_lahir,
            COALESCE(p.\`No Identitas\`, '') AS no_identitas,
            COALESCE(h.\`Total Bayar\`, h.\`Total Harga\`, 0) AS total_belanja,
            d.\`Primary\` AS item_primary,
            d.\`ID Barang\` AS kode_barcode,
            d.\`Keterangan\` AS nama_barang,
            d.\`Berat EK\` AS berat,
            d.\`Harga EK Per Gram\` AS harga_satuan,
            d.\`Total Harga\` AS subtotal
         FROM tblpenjualan h
         JOIN tblpenjualanitem d ON h.\`Primary\` = d.\`PrimaryTransaksi\`
         LEFT JOIN \`${custTable}\` p ON h.\`PrimaryPelanggan\` = p.\`Primary\`
         WHERE h.\`Primary\` IN (${placeholders})
         ORDER BY h.\`Primary\` ASC, d.\`Primary\` ASC`,
        ids
    );
    return rows;
}

async function fetchHeaderCompleteness(pool, minExclusiveId, maxInclusiveId) {
    const [rows] = await pool.execute(
        `SELECT
            h.\`Primary\` AS id,
            (h.\`Tanggal\` < CURDATE()) AS is_past_day,
            (h.\`Tanggal\` = CURDATE()) AS is_today,
            h.\`ID Barang\` AS header_barcodes,
            COALESCE(h.\`Total Harga\`, 0) AS header_total,
            COUNT(d.\`Primary\`) AS item_cnt,
            COALESCE(SUM(d.\`Total Harga\`), 0) AS items_total
         FROM tblpenjualan h
         LEFT JOIN tblpenjualanitem d ON h.\`Primary\` = d.\`PrimaryTransaksi\`
         WHERE h.\`Primary\` > ? AND h.\`Primary\` <= ?
         GROUP BY h.\`Primary\`
         ORDER BY h.\`Primary\` ASC;`,
        [minExclusiveId, maxInclusiveId]
    );
    return rows;
}

async function fetchSalesBatch(pool, lastId, gapTracker, { needPegawai, floor }) {
    const [headers] = await pool.execute(
        `SELECT DISTINCT h.\`Primary\` AS id
         FROM tblpenjualan h
         JOIN tblpenjualanitem d ON h.\`Primary\` = d.\`PrimaryTransaksi\`
         WHERE h.\`Primary\` > ?
         ORDER BY h.\`Primary\` ASC
         LIMIT ${SALES_BATCH_LIMIT};`,
        [lastId]
    );

    if (headers.length === 0) {
        return { lastId, headerCount: 0, safeMaxId: lastId, safeRows: [], pegawaiMap: new Map(), blockedById: null };
    }

    const ids = headers.map(h => Number(h.id));
    const maxId = ids[ids.length - 1];

    // Cek kelengkapan SEMUA header di rentang lastId..maxId (kosong, parsial multi-item, maupun loncatan InnoDB uncommitted)
    const headerStats = await fetchHeaderCompleteness(pool, lastId, maxId);
    const presentIds = new Set();
    let hasTodayRow = false;
    const pendingHeaders = [];

    for (const row of headerStats) {
        const hid = Number(row.id);
        presentIds.add(hid);
        if (Number(row.is_today) === 1) hasTodayRow = true;
        const check = isHeaderIncomplete(row);
        if (check.incomplete) {
            pendingHeaders.push({
                id: hid,
                is_past_day: Number(row.is_past_day) === 1 ? 1 : 0,
                kind: 'incomplete',
                reason: check.reason,
            });
        }
    }

    const unseenGaps = detectUnseenGaps(lastId, presentIds, maxId, hasTodayRow);
    const allPending = [...pendingHeaders, ...unseenGaps];

    const gapResult = resolveSafeGapBound(allPending, maxId, gapTracker);
    if (gapResult.skippedOrphanIds.length > 0) {
        console.warn(`[GAP ORPHAN SKIP ${floor}] Melewati ID belum lengkap/lompat (>TTL / hari lalu): ID ${gapResult.skippedOrphanIds.join(', ')}`);
    }
    if (gapResult.blockedById !== null) {
        const waitedSec = Math.floor(gapResult.waitedMs / 1000);
        console.warn(`[GAP HOLD ${floor}] Transaksi ID ${gapResult.blockedById} ditahan (${gapResult.blockedReason}, ${waitedSec}s). Batas aman: ${gapResult.safeMaxId}.`);
    }

    const safeIds = ids.filter(id => id <= gapResult.safeMaxId);
    if (safeIds.length === 0) {
        return {
            lastId,
            headerCount: headers.length,
            safeMaxId: gapResult.safeMaxId,
            safeRows: [],
            pegawaiMap: new Map(),
            blockedById: gapResult.blockedById,
        };
    }

    const safeRows = await fetchSalesRowsByIds(pool, safeIds);
    const pegawaiMap = needPegawai ? await fetchPegawaiMap(pool, safeRows) : new Map();

    return {
        lastId,
        headerCount: headers.length,
        safeMaxId: gapResult.safeMaxId,
        safeRows,
        pegawaiMap,
        blockedById: gapResult.blockedById,
    };
}

// Safety-net lookback lokal (0 HTTP call / 0 Firestore read bila normal): tangkap item telat commit di belakang watermark
async function syncInventoryLookback(pool, invState, ctx) {
    if (invState.lastId <= 0 || invState.lastItemId <= 0) return;
    const minItemId = Math.max(0, invState.lastItemId - INV_ITEM_LOOKBACK_SPAN);
    const [candidates] = await pool.execute(
        `SELECT
            h.\`Primary\` AS id,
            h.\`No Penjualan\` AS no_faktur,
            h.\`Tanggal\` AS tgl_transaksi,
            h.\`Jam\` AS jam_transaksi,
            h.\`ID Pegawai\` AS id_pegawai,
            d.\`Primary\` AS item_primary,
            d.\`ID Barang\` AS kode_barcode
         FROM tblpenjualanitem d
         JOIN tblpenjualan h ON h.\`Primary\` = d.\`PrimaryTransaksi\`
         WHERE d.\`Primary\` > ? AND h.\`Primary\` <= ?
         ORDER BY d.\`Primary\` ASC;`,
        [minItemId, invState.lastId]
    );

    const recentSet = new Set(invState.recentItemIds);
    const missedRows = candidates.filter(r => !recentSet.has(Number(r.item_primary)) && isGoldBarcode(r.kode_barcode));
    if (missedRows.length === 0) return;

    const pegawaiMap = await fetchPegawaiMap(pool, missedRows);
    const payload = buildInventorySalesPayload({
        storeId: ctx.storeId,
        isTestMode: false,
        rows: missedRows,
        pegawaiMap,
    });
    if (payload.sales_data.length === 0) return;

    if (ctx.dryRun) {
        console.log(`[DRY-RUN INV LOOKBACK ${ctx.floor}] Menemukan ${payload.sales_data.length} item susulan di belakang watermark.`);
        return;
    }

    console.warn(`[INV LOOKBACK ${ctx.floor}] Menemukan ${payload.sales_data.length} item telat commit di belakang watermark! Mengirim pemulihan otomatis...`);
    const res = await axios.post(ctx.webhookSalesUrl, payload, {
        headers: { 'Content-Type': 'application/json', 'x-api-key': ctx.invApiKey },
        family: 4,
        timeout: HTTP_TIMEOUT_MS,
    });

    if (res.status >= 200 && res.status < 300) {
        const ackedIds = missedRows.map(r => Number(r.item_primary)).filter(Number.isFinite);
        invState.lastItemId = Math.max(invState.lastItemId, ...ackedIds);
        invState.recentItemIds = mergeRecentIds(invState.recentItemIds, ackedIds, MAX_RECENT_ITEM_IDS);
        saveWatermark(ctx.invStateFile, invState.lastId, ctx.stateMeta, {
            lastItemId: invState.lastItemId,
            recentItemIds: invState.recentItemIds,
        });
        console.log(`[INV LOOKBACK OK ${ctx.floor}] ${ackedIds.length} item susulan berhasil dipulihkan.`);
    }
}

async function syncMemberLookback(pool, memberState, ctx) {
    if (memberState.lastId <= 0 || memberState.recentTxIds.length === 0) return;
    const minTxId = Math.max(0, memberState.lastId - MEMBER_TX_LOOKBACK_SPAN);
    const headerStats = await fetchHeaderCompleteness(pool, minTxId, memberState.lastId);
    const recentSet = new Set(memberState.recentTxIds);

    const missedCompleteIds = headerStats
        .filter(h => !recentSet.has(Number(h.id)) && !isHeaderIncomplete(h).incomplete)
        .map(h => Number(h.id));
    if (missedCompleteIds.length === 0) return;

    const rows = await fetchSalesRowsByIds(pool, missedCompleteIds);
    const payload = buildMemberSalesPayload({
        storeId: ctx.storeId,
        floorId: ctx.floor,
        rows,
    });
    if (payload.transactions.length === 0) return;

    if (ctx.dryRun) {
        console.log(`[DRY-RUN MEMBER LOOKBACK ${ctx.floor}] Menemukan ${payload.batch_size} faktur susulan (ID: ${missedCompleteIds.join(', ')}).`);
        return;
    }

    console.warn(`[MEMBER LOOKBACK ${ctx.floor}] Menemukan ${payload.batch_size} faktur telat commit (ID: ${missedCompleteIds.join(', ')})! Mengirim pemulihan otomatis...`);
    const res = await axios.post(ctx.memberApiUrl, payload, {
        headers: { 'Content-Type': 'application/json', 'X-Sync-Token': ctx.memberApiKey },
        family: 4,
        timeout: HTTP_TIMEOUT_MS,
    });

    if (res.status >= 200 && res.status < 300) {
        const failedCount = Number(res.data?.failed_count || 0);
        if (failedCount > 0) {
            recordFailedInvoices(ctx.failedMemberFile, ctx.storeId, res.data?.failed_invoices || []);
        }
        memberState.recentTxIds = mergeRecentIds(memberState.recentTxIds, missedCompleteIds, MAX_RECENT_TX_IDS);
        saveWatermark(ctx.memberStateFile, memberState.lastId, ctx.stateMeta, {
            recentTxIds: memberState.recentTxIds,
        });
        console.log(`[MEMBER LOOKBACK OK ${ctx.floor}] ${missedCompleteIds.length} faktur susulan berhasil dipulihkan.`);
    }
}

async function fetchTestSalesBatch(pool, testTxId, { needPegawai }) {
    let ids = [];
    if (testTxId) {
        ids = [testTxId];
    } else {
        const [headers] = await pool.execute(
            `SELECT DISTINCT h.\`Primary\` AS id
             FROM tblpenjualan h
             JOIN tblpenjualanitem d ON h.\`Primary\` = d.\`PrimaryTransaksi\`
             ORDER BY h.\`Primary\` DESC
             LIMIT 3;`
        );
        ids = headers.map(h => Number(h.id)).reverse();
    }

    if (ids.length === 0) {
        return { safeRows: [], pegawaiMap: new Map() };
    }
    const safeRows = await fetchSalesRowsByIds(pool, ids);
    const pegawaiMap = needPegawai ? await fetchPegawaiMap(pool, safeRows) : new Map();
    return { safeRows, pegawaiMap };
}

// ==========================================
// 5. DISPATCHERS (FAULT-ISOLATED PER TARGET)
// ==========================================

async function dispatchInventorySales(batch, ctx, invState = null) {
    const { storeId, floor, webhookSalesUrl, invApiKey, invStateFile, stateMeta, testMode, dryRun } = ctx;
    if (batch.safeRows.length === 0) return { advanced: false, fullBatch: false };

    const payload = buildInventorySalesPayload({
        storeId,
        isTestMode: testMode,
        rows: batch.safeRows,
        pegawaiMap: batch.pegawaiMap,
    });

    const batchItemIds = batch.safeRows.map(r => Number(r.item_primary)).filter(n => Number.isFinite(n) && n > 0);
    const persistState = (nextLastId) => {
        const nextLastItemId = Math.max(invState?.lastItemId || 0, ...batchItemIds, 0);
        const nextRecentItemIds = mergeRecentIds(invState?.recentItemIds, batchItemIds, MAX_RECENT_ITEM_IDS);
        if (invState) {
            invState.lastId = nextLastId;
            invState.lastItemId = nextLastItemId;
            invState.recentItemIds = nextRecentItemIds;
        }
        saveWatermark(invStateFile, nextLastId, stateMeta, {
            lastItemId: nextLastItemId,
            recentItemIds: nextRecentItemIds,
        });
    };

    if (payload.sales_data.length === 0) {
        if (!testMode && !dryRun && batch.safeMaxId > batch.lastId) {
            persistState(batch.safeMaxId);
            console.log(`[INV SALES ${floor}] ${batch.safeRows.length} item non-emas dilewati. Watermark maju -> ${batch.safeMaxId}`);
            return { advanced: true, fullBatch: batch.headerCount >= SALES_BATCH_LIMIT };
        }
        console.log(`[INV SALES ${floor}] Tidak ada item emas pada batch ini.`);
        return { advanced: false, fullBatch: false };
    }

    if (dryRun) {
        console.log(`[DRY-RUN INV SALES ${floor}] ${payload.sales_data.length} item emas -> ${webhookSalesUrl}`);
        console.log(JSON.stringify(payload, null, 2));
        return { advanced: false, fullBatch: false };
    }

    console.log(`[INV SALES POST ${floor}] Mengirim ${payload.sales_data.length} item emas ke ${webhookSalesUrl}...`);
    const res = await axios.post(webhookSalesUrl, payload, {
        headers: { 'Content-Type': 'application/json', 'x-api-key': invApiKey },
        family: 4,
        timeout: HTTP_TIMEOUT_MS,
    });

    if (res.status >= 200 && res.status < 300) {
        if (!testMode && batch.safeMaxId > batch.lastId) {
            persistState(batch.safeMaxId);
            console.log(`[INV SALES OK ${floor}] HTTP ${res.status}. Watermark -> ${batch.safeMaxId}`);
            return { advanced: true, fullBatch: batch.headerCount >= SALES_BATCH_LIMIT };
        }
        console.log(`[INV SALES OK ${floor}] HTTP ${res.status} (mode test, watermark tidak diubah).`);
    } else {
        console.warn(`[INV SALES WARN ${floor}] HTTP ${res.status}. Watermark ditahan.`);
    }
    return { advanced: false, fullBatch: false };
}

async function dispatchMemberSales(batch, ctx, memberState = null) {
    const { storeId, floor, memberApiUrl, memberApiKey, memberStateFile, failedMemberFile, stateMeta, testMode, dryRun } = ctx;
    if (batch.safeRows.length === 0) return { advanced: false, fullBatch: false };

    const payload = buildMemberSalesPayload({
        storeId,
        floorId: floor,
        rows: batch.safeRows,
    });

    if (payload.transactions.length === 0) return { advanced: false, fullBatch: false };

    if (dryRun) {
        console.log(`[DRY-RUN MEMBER ${floor}] ${payload.batch_size} faktur (${batch.safeRows.length} item) -> ${memberApiUrl}`);
        console.log(JSON.stringify(payload, null, 2));
        return { advanced: false, fullBatch: false };
    }

    console.log(`[MEMBER POST ${floor}] Mengirim ${payload.batch_size} faktur (${batch.safeRows.length} item) ke ${memberApiUrl}...`);
    const res = await axios.post(memberApiUrl, payload, {
        headers: { 'Content-Type': 'application/json', 'X-Sync-Token': memberApiKey },
        family: 4,
        timeout: HTTP_TIMEOUT_MS,
    });

    if (res.status >= 200 && res.status < 300) {
        const failedCount = Number(res.data?.failed_count || 0);
        if (failedCount > 0) {
            const failedList = res.data?.failed_invoices || [];
            console.error(`[MEMBER PARTIAL FAIL ${floor}] ${failedCount} faktur gagal (dicatat ke ${path.basename(failedMemberFile)}):`, JSON.stringify(failedList));
            if (!testMode) {
                recordFailedInvoices(failedMemberFile, storeId, failedList);
            }
        }
        if (!testMode && batch.safeMaxId > batch.lastId) {
            const batchTxIds = [...new Set(batch.safeRows.map(r => Number(r.id)).filter(n => Number.isFinite(n) && n > 0))];
            const nextRecentTxIds = mergeRecentIds(memberState?.recentTxIds, batchTxIds, MAX_RECENT_TX_IDS);
            if (memberState) {
                memberState.lastId = batch.safeMaxId;
                memberState.recentTxIds = nextRecentTxIds;
            }
            saveWatermark(memberStateFile, batch.safeMaxId, stateMeta, {
                recentTxIds: nextRecentTxIds,
            });
            console.log(`[MEMBER OK ${floor}] HTTP ${res.status}. Watermark -> ${batch.safeMaxId}`);
            return { advanced: true, fullBatch: batch.headerCount >= SALES_BATCH_LIMIT };
        }
        console.log(`[MEMBER OK ${floor}] HTTP ${res.status} (mode test, watermark tidak diubah).`);
    } else {
        console.warn(`[MEMBER WARN ${floor}] HTTP ${res.status}. Watermark ditahan.`);
    }
    return { advanced: false, fullBatch: false };
}

async function syncInventoryVoid(pool, ctx) {
    const { storeId, floor, webhookVoidUrl, invApiKey, voidStateFile, legacyVoidStateFile, stateMeta, dryRun } = ctx;
    const lastVoidId = await getOrInitWatermark(pool, {
        file: voidStateFile,
        legacyFile: legacyVoidStateFile,
        table: 'tblsejarahpenjualanhapus',
        dateColumn: 'Tanggal Hapus',
        label: `VOID ${floor}`,
        meta: stateMeta,
        dryRun,
    });

    const [voidRows] = await pool.execute(
        `SELECT
            \`Primary\` AS id,
            \`No Penjualan\` AS no_faktur,
            \`ID Barang\` AS kode_barcode,
            \`Tanggal Hapus\` AS tgl_hapus,
            \`Jam\` AS jam_hapus,
            \`Dihapus Oleh\` AS dihapus_oleh
         FROM tblsejarahpenjualanhapus
         WHERE \`Primary\` > ?
         ORDER BY \`Primary\` ASC
         LIMIT ${VOID_BATCH_LIMIT};`,
        [lastVoidId]
    );

    if (voidRows.length === 0) return { advanced: false, fullBatch: false };
    const maxVoidId = Number(voidRows[voidRows.length - 1].id);
    const payload = buildInventoryVoidPayload({ storeId, rows: voidRows });

    if (payload.void_data.length === 0) {
        if (!dryRun && maxVoidId > lastVoidId) {
            saveWatermark(voidStateFile, maxVoidId, stateMeta);
            console.log(`[INV VOID ${floor}] ${voidRows.length} void non-emas dilewati. Watermark maju -> ${maxVoidId}`);
            return { advanced: true, fullBatch: voidRows.length >= VOID_BATCH_LIMIT };
        }
        return { advanced: false, fullBatch: false };
    }

    if (dryRun) {
        console.log(`[DRY-RUN INV VOID ${floor}] ${payload.void_data.length} void emas -> ${webhookVoidUrl}`);
        console.log(JSON.stringify(payload, null, 2));
        return { advanced: false, fullBatch: false };
    }

    console.log(`[INV VOID POST ${floor}] Mengirim ${payload.void_data.length} void emas ke ${webhookVoidUrl}...`);
    const res = await axios.post(webhookVoidUrl, payload, {
        headers: { 'Content-Type': 'application/json', 'x-api-key': invApiKey },
        family: 4,
        timeout: HTTP_TIMEOUT_MS,
    });

    if (res.status >= 200 && res.status < 300) {
        if (maxVoidId > lastVoidId) {
            saveWatermark(voidStateFile, maxVoidId, stateMeta);
            console.log(`[INV VOID OK ${floor}] HTTP ${res.status}. Watermark -> ${maxVoidId}`);
            return { advanced: true, fullBatch: voidRows.length >= VOID_BATCH_LIMIT };
        }
    } else {
        console.warn(`[INV VOID WARN ${floor}] HTTP ${res.status}. Watermark ditahan.`);
    }
    return { advanced: false, fullBatch: false };
}

// ==========================================
// 6. CYCLE ORCHESTRATION & DAEMON LOOP
// ==========================================

function formatError(err) {
    if (err?.code === 'ECONNREFUSED') return `Koneksi MySQL ditolak (${err.address || ''}:${err.port || ''})`;
    if (err?.response) return `HTTP ${err.response.status}: ${typeof err.response.data === 'string' ? err.response.data : JSON.stringify(err.response.data)}`;
    return err?.message || String(err);
}

async function runSyncCycle(pool, ctx, gapTracker) {
    const { floor, inventoryEnabled, memberEnabled, invStateFile, legacyInvStateFile, memberStateFile, legacyMemberStateFiles, stateMeta, testMode, testTxId, dryRun } = ctx;

    // Mode Test: 1x jalan pada data historis tanpa menyentuh watermark
    if (testMode) {
        const batch = await fetchTestSalesBatch(pool, testTxId, { needPegawai: inventoryEnabled });
        console.log(`[TEST ${floor}] Mengambil ${batch.safeRows.length} baris item${testTxId ? ` (TX #${testTxId})` : ' (3 transaksi terakhir)'}.`);
        const tasks = [];
        if (inventoryEnabled) tasks.push(dispatchInventorySales(batch, ctx));
        if (memberEnabled) tasks.push(dispatchMemberSales(batch, ctx));
        const results = await Promise.allSettled(tasks);
        results.forEach((r, idx) => {
            if (r.status === 'rejected') console.error(`[TEST ERROR #${idx + 1} ${floor}]`, formatError(r.reason));
        });
        return { hasMoreBacklog: false };
    }

    // Mode Produksi: baca/init watermark state independen per target
    let invState = null;
    let memberState = null;

    if (inventoryEnabled) {
        invState = await getOrInitWatermarkState(pool, {
            file: invStateFile,
            legacyFile: legacyInvStateFile,
            table: 'tblpenjualan',
            dateColumn: 'Tanggal',
            label: `INV SALES ${floor}`,
            meta: stateMeta,
            dryRun,
        });
        await ensureInventoryLookbackBaseline(pool, invState, ctx);
    }
    if (memberEnabled) {
        memberState = await getOrInitWatermarkState(pool, {
            file: memberStateFile,
            legacyFile: legacyMemberStateFiles,
            table: 'tblpenjualan',
            dateColumn: 'Tanggal',
            label: `MEMBER ${floor}`,
            meta: stateMeta,
            dryRun,
        });
        await ensureMemberLookbackBaseline(pool, memberState, ctx);
    }

    const invLastId = invState ? invState.lastId : null;
    const memberLastId = memberState ? memberState.lastId : null;

    // Fast-path: 1x query gabungan jika watermark Inventory & Member sejajar (99.9% kondisi normal)
    let invBatch = null;
    let memberBatch = null;

    if (inventoryEnabled && memberEnabled && invLastId === memberLastId) {
        const sharedBatch = await fetchSalesBatch(pool, invLastId, gapTracker, { needPegawai: true, floor });
        invBatch = sharedBatch;
        memberBatch = sharedBatch;
    } else {
        if (inventoryEnabled) {
            invBatch = await fetchSalesBatch(pool, invLastId, gapTracker, { needPegawai: true, floor });
        }
        if (memberEnabled) {
            memberBatch = await fetchSalesBatch(pool, memberLastId, gapTracker, { needPegawai: false, floor });
        }
    }

    // Dispatch paralel & terisolasi (kegagalan 1 server tidak menghalangi server lain)
    const dispatchJobs = [];
    if (inventoryEnabled && invBatch) {
        dispatchJobs.push({ name: 'INV SALES', promise: dispatchInventorySales(invBatch, ctx, invState) });
    }
    if (memberEnabled && memberBatch) {
        dispatchJobs.push({ name: 'MEMBER', promise: dispatchMemberSales(memberBatch, ctx, memberState) });
    }
    if (inventoryEnabled) {
        dispatchJobs.push({ name: 'INV VOID', promise: syncInventoryVoid(pool, ctx) });
    }

    const settled = await Promise.allSettled(dispatchJobs.map(j => j.promise));
    let hasMoreBacklog = false;

    settled.forEach((result, idx) => {
        const jobName = dispatchJobs[idx].name;
        if (result.status === 'rejected') {
            console.error(`[${jobName} ERROR ${floor}]`, formatError(result.reason));
        } else if (result.value && result.value.advanced && result.value.fullBatch) {
            hasMoreBacklog = true;
        }
    });

    // Safety-net lookback lokal (0 HTTP call bila tidak ada item/faktur telat commit di belakang watermark)
    const lookbackJobs = [];
    if (inventoryEnabled && invState) {
        lookbackJobs.push({ name: 'INV LOOKBACK', promise: syncInventoryLookback(pool, invState, ctx) });
    }
    if (memberEnabled && memberState) {
        lookbackJobs.push({ name: 'MEMBER LOOKBACK', promise: syncMemberLookback(pool, memberState, ctx) });
    }
    const lookbackSettled = await Promise.allSettled(lookbackJobs.map(j => j.promise));
    lookbackSettled.forEach((result, idx) => {
        if (result.status === 'rejected') {
            console.error(`[${lookbackJobs[idx].name} ERROR ${floor}]`, formatError(result.reason));
        }
    });

    return { hasMoreBacklog };
}

async function main() {
    loadLocalEnv(__dirname);

    let cli;
    try {
        cli = parseCliArgs(process.argv.slice(2));
    } catch (e) {
        console.error(`[CONFIG ERROR] ${e.message}`);
        process.exit(1);
    }

    const floor = cli.floor;
    const storeId = floor === 'L2' ? 'MELATI-ATAS' : 'MELATI-BAWAH';
    const dbName = floor === 'L2' ? 'core_dbtokomasmelatiatas' : 'core_dbtokomasmelatibawah';

    const invBaseUrl = String(process.env.INVENTORY_API_BASE_URL || process.env.SYNC_API_BASE_URL || DEFAULT_INVENTORY_BASE_URL).replace(/\/+$/, '');
    const invApiKey = String(process.env.INVENTORY_SYNC_API_KEY || process.env.SYNC_API_KEY || '').trim();
    const memberApiUrl = String(process.env.MEMBER_SYNC_API_URL || process.env.SYNC_API_URL || DEFAULT_MEMBER_API_URL).trim();
    const memberApiKey = String(process.env.MEMBER_SYNC_API_KEY || '').trim();

    const inventoryEnabled = Boolean(invApiKey) && cli.only !== 'member';
    const memberEnabled = Boolean(memberApiKey) && cli.only !== 'inventory';

    if (!inventoryEnabled && !memberEnabled) {
        console.error('[FATAL] Tidak ada target sync yang aktif. Set INVENTORY_SYNC_API_KEY (atau SYNC_API_KEY) dan/atau MEMBER_SYNC_API_KEY di .env.');
        process.exit(1);
    }

    const dbConfig = {
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT, 10) || 3307,
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '123',
        database: dbName,
        insecureAuth: true,
        connectTimeout: 5000,
        dateStrings: true,
        waitForConnections: true,
        connectionLimit: 2,
        queueLimit: 0,
        enableKeepAlive: true,
    };

    const stateDir = resolveStateDir(__dirname);
    const ctx = {
        floor,
        storeId,
        dbName,
        stateDir,
        inventoryEnabled,
        memberEnabled,
        invApiKey,
        webhookSalesUrl: `${invBaseUrl}/syncDesktopSales`,
        webhookVoidUrl: `${invBaseUrl}/syncDesktopVoid`,
        memberApiKey,
        memberApiUrl,
        invStateFile: path.join(stateDir, `last_sync_state_inventory_${floor}.json`),
        legacyInvStateFile: path.join(__dirname, `last_sync_state_inventory_${floor}.json`),
        voidStateFile: path.join(stateDir, `last_sync_void_state_${floor}.json`),
        legacyVoidStateFile: path.join(__dirname, `last_sync_void_state_${floor}.json`),
        memberStateFile: path.join(stateDir, `last_sync_state_member_${floor}.json`),
        legacyMemberStateFiles: [
            path.join(__dirname, `last_sync_state_member_${floor}.json`),
            path.join(stateDir, `last_sync_state_${floor}.json`),
            path.join(__dirname, `last_sync_state_${floor}.json`),
        ],
        failedMemberFile: path.join(stateDir, `failed_sync_member_${floor}.json`),
        stateMeta: { floor, store_id: storeId, database: dbName },
        testMode: cli.testMode,
        testTxId: cli.testTxId,
        dryRun: cli.dryRun,
    };

    console.log('====================================================');
    console.log(`Melati Unified Sync Agent (${floor} | ${storeId})`);
    console.log(`DB        : ${dbConfig.host}:${dbConfig.port}/${dbName}`);
    console.log(`State Dir : ${stateDir}`);
    console.log(`Inventory : ${inventoryEnabled ? ctx.webhookSalesUrl : 'DISABLED (key tidak diset / --only=member)'}`);
    console.log(`Membercard: ${memberEnabled ? ctx.memberApiUrl : 'DISABLED (key tidak diset / --only=inventory)'}`);
    console.log(`Mode      : ${cli.testMode ? 'TESTING' : 'PRODUKSI'}${cli.dryRun ? ' [DRY-RUN]' : ''}${cli.once ? ' [ONCE]' : ''}`);
    console.log('====================================================');

    const pool = mysql.createPool(dbConfig);
    const gapTracker = new Map();

    let isSyncing = false;
    let shuttingDown = false;
    let nextTimer = null;

    async function shutdown(signal) {
        if (shuttingDown) return;
        shuttingDown = true;
        console.log(`\n[${signal} ${floor}] Menutup Unified Sync Agent secara aman...`);
        if (nextTimer) clearTimeout(nextTimer);
        // Tunggu singkat jika siklus masih berjalan agar tidak memutus HTTP/write di tengah jalan
        const deadline = Date.now() + 5000;
        while (isSyncing && Date.now() < deadline) {
            await new Promise(r => setTimeout(r, 100));
        }
        try { await pool.end(); } catch (e) {}
        process.exit(0);
    }

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));

    async function loop() {
        if (shuttingDown) return;
        if (isSyncing) return;

        isSyncing = true;
        let hasMoreBacklog = false;
        try {
            const res = await runSyncCycle(pool, ctx, gapTracker);
            hasMoreBacklog = Boolean(res?.hasMoreBacklog);
        } catch (err) {
            console.error(`[CYCLE ERROR ${floor}]`, formatError(err));
        } finally {
            isSyncing = false;
        }

        if (cli.testMode || cli.once || shuttingDown) {
            try { await pool.end(); } catch (e) {}
            return;
        }

        const delayMs = hasMoreBacklog ? CATCHUP_DELAY_MS : POLL_INTERVAL_MS;
        nextTimer = setTimeout(loop, delayMs);
    }

    await loop();
}

if (require.main === module) {
    main();
}

module.exports = {
    GOLD_PREFIX_REGEX,
    GAP_TTL_MS,
    UNSEEN_GAP_TTL_MS,
    parseCliArgs,
    getLocalTzOffset,
    formatMySQLDateTime,
    formatMemberDateTime,
    formatPhoneNumber,
    formatBirthDate,
    isGoldBarcode,
    countHeaderBarcodes,
    isHeaderIncomplete,
    detectUnseenGaps,
    resolveNamaSales,
    buildInventorySalesPayload,
    buildInventoryVoidPayload,
    buildMemberSalesPayload,
    resolveSafeGapBound,
    mergeRecentIds,
    resolveStateDir,
    writeJsonAtomic,
    readWatermark,
    readWatermarkState,
    saveWatermark,
    recordFailedInvoices,
};
