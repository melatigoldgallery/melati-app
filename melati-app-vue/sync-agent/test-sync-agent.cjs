// test-sync-agent.cjs - Verifikasi otomatis kontrak payload, gap TTL, dan atomic state
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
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
    buildInventorySalesPayload,
    buildInventoryVoidPayload,
    buildMemberSalesPayload,
    resolveSafeGapBound,
    mergeRecentIds,
    resolveStateDir,
    readWatermark,
    readWatermarkState,
    saveWatermark,
    recordFailedInvoices,
} = require('./sync-agent-unified.cjs');

let passed = 0;
function test(name, fn) {
    fn();
    passed++;
    console.log(`  [PASS] ${name}`);
}

console.log('Menjalankan self-test sync-agent-unified.cjs...');

test('parseCliArgs: default & flags valid', () => {
    assert.deepStrictEqual(parseCliArgs([]), {
        floor: 'L1', testMode: false, testTxId: null, dryRun: false, once: false, only: null,
    });
    assert.deepStrictEqual(parseCliArgs(['l2', '--tx=9988', '--dry-run', '--only=inventory']), {
        floor: 'L2', testMode: true, testTxId: 9988, dryRun: true, once: false, only: 'inventory',
    });
    assert.throws(() => parseCliArgs(['L3']), /lantai tidak valid/i);
    assert.throws(() => parseCliArgs(['L1', '--only=foo']), /--only tidak valid/i);
});

test('formatMySQLDateTime & formatMemberDateTime: string DATE/TIME, DATETIME jam, dan offset lokal', () => {
    const tz = getLocalTzOffset();
    assert.strictEqual(formatMySQLDateTime('2026-08-15', '14:30:05', '+08:00'), '2026-08-15T14:30:05+08:00');
    assert.strictEqual(formatMySQLDateTime('2026-12-12', '2026-12-12 11:07:10', '+08:00'), '2026-12-12T11:07:10+08:00');
    assert.strictEqual(formatMySQLDateTime('2026-08-15 00:00:00', '1899-12-30 09:15:22', '+08:00'), '2026-08-15T09:15:22+08:00');
    assert.strictEqual(formatMySQLDateTime('2026-08-15', null), `2026-08-15T00:00:00${tz}`);

    // Kolom `Jam` MySQL POS bertipe DATETIME ("YYYY-MM-DD HH:mm:ss") tidak boleh menggandakan tanggal
    assert.strictEqual(formatMemberDateTime('2026-12-12', '2026-12-12 11:07:10'), '2026-12-12 11:07:10');
    assert.strictEqual(formatMemberDateTime('2026-08-15', '10:05:00'), '2026-08-15 10:05:00');
    assert.strictEqual(formatMemberDateTime('2026-08-15', null), '2026-08-15 00:00:00');
});

test('formatPhoneNumber & formatBirthDate: kontrak Membercard Laravel', () => {
    assert.strictEqual(formatPhoneNumber('0812-3456-7890'), '6281234567890');
    assert.strictEqual(formatPhoneNumber('8123456789'), '628123456789');
    assert.strictEqual(formatPhoneNumber('+62 811 2233'), '628112233');
    assert.strictEqual(formatPhoneNumber(''), '');

    assert.strictEqual(formatBirthDate('0000-00-00'), null);
    assert.strictEqual(formatBirthDate('0000-00-00 00:00:00'), null);
    assert.strictEqual(formatBirthDate(''), null);
    assert.strictEqual(formatBirthDate(null), null);
    assert.strictEqual(formatBirthDate('1995-04-20'), '1995-04-20');
});

test('Payload Inventory Sales vs Membercard Sales: kontrak 100% terjaga tanpa duplikasi', () => {
    const rows = [
        {
            id: 5001,
            no_faktur: 'PJ-001',
            tgl_transaksi: '2026-08-15',
            jam_transaksi: '2026-08-15 10:05:00',
            id_pegawai: 'EMP01',
            header_barcodes: 'c12345, PKG-01',
            customer_local_id: 77,
            no_telp: '08123456789',
            nama_pelanggan: 'Siti',
            kode_pelanggan: 'MBR-77',
            tgl_lahir: '0000-00-00',
            no_identitas: '51710001',
            total_belanja: '4500000',
            kode_barcode: ' c12345 ',
            nama_barang: 'Cincin 17K',
            berat: '3.25',
            harga_satuan: '1200000',
            subtotal: '3900000',
        },
        {
            id: 5001,
            no_faktur: 'PJ-001',
            tgl_transaksi: '2026-08-15',
            jam_transaksi: '2026-08-15 10:05:00',
            id_pegawai: 'EMP01',
            header_barcodes: 'c12345, PKG-01',
            customer_local_id: 77,
            no_telp: '08123456789',
            nama_pelanggan: 'Siti',
            kode_pelanggan: 'MBR-77',
            tgl_lahir: '0000-00-00',
            no_identitas: '51710001',
            total_belanja: '4500000',
            kode_barcode: 'PKG-01', // non-emas (prefix P tidak termasuk GOLD_PREFIX_REGEX): diabaikan Inventory, tetap dikirim ke Membercard
            nama_barang: 'Kotak Perhiasan',
            berat: '0',
            harga_satuan: '600000',
            subtotal: '600000',
        },
        {
            id: 5002,
            no_faktur: 'PJ-002',
            tgl_transaksi: '2026-08-15',
            jam_transaksi: '10:12:00',
            id_pegawai: '',
            customer_local_id: 0,
            no_telp: '',
            nama_pelanggan: 'Guest/Non-Member',
            kode_pelanggan: '',
            tgl_lahir: '',
            no_identitas: '',
            total_belanja: '1000000',
            kode_barcode: 'hl999',
            nama_barang: 'Anting HL',
            berat: '1.1',
            harga_satuan: '900000',
            subtotal: '1000000',
        },
    ];

    const pegawaiMap = new Map([['EMP01', 'Budi Sales']]);
    const syncedAt = '2026-08-15T02:15:00.000Z';

    const tz = getLocalTzOffset();
    const inv = buildInventorySalesPayload({ storeId: 'MELATI-BAWAH', isTestMode: false, rows, pegawaiMap, syncedAt });
    assert.strictEqual(inv.store_id, 'MELATI-BAWAH');
    assert.strictEqual(inv.is_test_payload, false);
    assert.strictEqual(inv.sales_data.length, 2);
    assert.deepStrictEqual(inv.sales_data[0], {
        desktop_item_id: 5001,
        invoice_no: 'PJ-001',
        barcode: 'C12345',
        tanggal_penjualan: `2026-08-15T10:05:00${tz}`,
        nama_sales: 'Budi Sales',
    });
    assert.strictEqual(inv.sales_data[1].barcode, 'HL999');
    assert.strictEqual(inv.sales_data[1].nama_sales, 'Unknown Sales');

    const mbr = buildMemberSalesPayload({ storeId: 'MELATI-BAWAH', floorId: 'L1', rows, syncedAt });
    assert.strictEqual(mbr.batch_size, 2);
    assert.strictEqual(mbr.transactions.length, 2);
    assert.strictEqual(mbr.transactions[0].items.length, 2); // termasuk PKG-01 non-emas
    assert.strictEqual(mbr.transactions[0].expected_item_count, 2);
    assert.strictEqual(mbr.transactions[0].transaction_date, '2026-08-15 10:05:00');
    assert.strictEqual(mbr.transactions[0].customer_phone, '628123456789');
    assert.strictEqual(mbr.transactions[0].customer_birth_date, null);
    assert.strictEqual(mbr.transactions[0].total_amount, 4500000);
    assert.strictEqual(mbr.transactions[0].items[0].weight_gram, 3.25);
});

test('buildInventoryVoidPayload: filter emas & default dihapus_oleh', () => {
    const voidPayload = buildInventoryVoidPayload({
        storeId: 'MELATI-ATAS',
        rows: [
            { id: 10, no_faktur: 'PJ-10', kode_barcode: 'k888', tgl_hapus: '2026-08-15', jam_hapus: '11:00:00', dihapus_oleh: '' },
            { id: 11, no_faktur: 'PJ-11', kode_barcode: 'NON-GOLD', tgl_hapus: '2026-08-15', jam_hapus: '11:01:00', dihapus_oleh: 'Admin' },
        ],
        syncedAt: '2026-08-15T03:02:00.000Z',
    });
    const tz = getLocalTzOffset();
    assert.strictEqual(voidPayload.void_data.length, 1);
    assert.deepStrictEqual(voidPayload.void_data[0], {
        void_item_id: 10,
        invoice_no: 'PJ-10',
        barcode: 'K888',
        tanggal_void: `2026-08-15T11:00:00${tz}`,
        dihapus_oleh: 'Unknown Admin',
    });
    assert.strictEqual(isGoldBarcode('NON-GOLD'), false);
    assert.strictEqual(isGoldBarcode('BL001'), true);
});

test('resolveSafeGapBound: hold gap baru, skip orphan > TTL, dan skip gap hari kemarin', () => {
    const tracker = new Map();
    const t0 = 1_700_000_000_000;

    // 1. Gap 1003 baru muncul hari ini -> tahan di 1002
    const r1 = resolveSafeGapBound([{ id: 1003, is_past_day: 0 }], 1005, tracker, t0, GAP_TTL_MS);
    assert.strictEqual(r1.safeMaxId, 1002);
    assert.strictEqual(r1.blockedById, 1003);
    assert.deepStrictEqual(r1.skippedOrphanIds, []);

    // 2. Masih dalam TTL (2 menit) -> tetap tahan di 1002
    const r2 = resolveSafeGapBound([{ id: 1003, is_past_day: 0 }], 1005, tracker, t0 + 120_000, GAP_TTL_MS);
    assert.strictEqual(r2.safeMaxId, 1002);
    assert.strictEqual(r2.blockedById, 1003);

    // 3. Lewat TTL (5 menit) -> lewati 1003 sebagai orphan, maju ke 1005
    const r3 = resolveSafeGapBound([{ id: 1003, is_past_day: 0 }], 1005, tracker, t0 + GAP_TTL_MS, GAP_TTL_MS);
    assert.strictEqual(r3.safeMaxId, 1005);
    assert.strictEqual(r3.blockedById, null);
    assert.deepStrictEqual(r3.skippedOrphanIds, [1003]);

    // 4. Gap dari hari kemarin langsung dilewati tanpa menunggu TTL
    const r4 = resolveSafeGapBound([{ id: 900, is_past_day: 1 }, { id: 1010, is_past_day: 0 }], 1012, tracker, t0, GAP_TTL_MS);
    assert.strictEqual(r4.safeMaxId, 1009);
    assert.strictEqual(r4.blockedById, 1010);
    assert.deepStrictEqual(r4.skippedOrphanIds, [900]);

    // 5. Unseen InnoDB gap (ID lompat belum commit) ditahan singkat UNSEEN_GAP_TTL_MS (60s), lalu dilewati
    const tracker2 = new Map();
    const gaps = detectUnseenGaps(197828, new Set([197830]), 197830, true);
    assert.strictEqual(gaps.length, 1);
    assert.strictEqual(gaps[0].id, 197829);
    const u1 = resolveSafeGapBound(gaps, 197830, tracker2, t0, GAP_TTL_MS, UNSEEN_GAP_TTL_MS);
    assert.strictEqual(u1.safeMaxId, 197828);
    assert.strictEqual(u1.blockedById, 197829);
    const u2 = resolveSafeGapBound(gaps, 197830, tracker2, t0 + UNSEEN_GAP_TTL_MS, GAP_TTL_MS, UNSEEN_GAP_TTL_MS);
    assert.strictEqual(u2.safeMaxId, 197830);
    assert.deepStrictEqual(u2.skippedOrphanIds, [197829]);
});

test('isHeaderIncomplete: deteksi kasus nyata GM-003608 (parsial 4/10 item), total mismatch, dan header lengkap', () => {
    assert.strictEqual(countHeaderBarcodes('GM-004279, KM-003688, GM-003608'), 3);
    assert.strictEqual(countHeaderBarcodes(''), 0);

    // Header 0 item
    assert.strictEqual(isHeaderIncomplete({ item_cnt: 0, header_barcodes: '', header_total: 1000, items_total: 0 }).incomplete, true);
    // Kasus nyata TX 197829: baru 4 dari 10 item masuk
    const partial = isHeaderIncomplete({
        item_cnt: 4,
        header_barcodes: 'GM-004279, KM-003688, KM-005156, KM-003914, CM-007950, GM-004165, KM-004936, KM-003826, KM-003997, GM-003608',
        header_total: 10381000,
        items_total: 4200000,
    });
    assert.strictEqual(partial.incomplete, true);
    assert.match(partial.reason, /partial_items\(4\/10\)/);
    // Total harga belum cocok meski header_barcodes kosong
    assert.strictEqual(isHeaderIncomplete({ item_cnt: 2, header_barcodes: '', header_total: 2000000, items_total: 1000000 }).incomplete, true);
    // Lengkap 10/10 item dan total cocok
    const complete = isHeaderIncomplete({
        item_cnt: 10,
        header_barcodes: 'GM-004279, KM-003688, KM-005156, KM-003914, CM-007950, GM-004165, KM-004936, KM-003826, KM-003997, GM-003608',
        header_total: 10381000,
        items_total: 10381000,
    });
    assert.strictEqual(complete.incomplete, false);
});

test('mergeRecentIds & readWatermarkState: simpan/baca lookback state secara atomik', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'melati-state-test-'));
    try {
        const stateFile = path.join(tmpDir, 'last_sync_state_inventory_L2.json');
        const merged = mergeRecentIds([10, 11, 12], [12, 13, 14], 4);
        assert.deepStrictEqual(merged, [11, 12, 13, 14]);

        saveWatermark(stateFile, 197829, { floor: 'L2' }, { lastItemId: 306416, recentItemIds: [306415, 306416] });
        const loaded = readWatermarkState(stateFile);
        assert.strictEqual(loaded.lastId, 197829);
        assert.strictEqual(loaded.lastItemId, 306416);
        assert.deepStrictEqual(loaded.recentItemIds, [306415, 306416]);
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});

test('Atomic watermark storage, legacy fallback, & failed_sync cap 500', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'melati-sync-test-'));
    try {
        const legacyFile = path.join(tmpDir, 'last_sync_state_L1.json');
        const newFile = path.join(tmpDir, 'last_sync_state_member_L1.json');
        const failedFile = path.join(tmpDir, 'failed_sync_member_L1.json');

        fs.writeFileSync(legacyFile, JSON.stringify({ last_id: 12345 }));
        const fromLegacy = readWatermark(newFile, legacyFile);
        assert.deepStrictEqual(fromLegacy, { lastId: 12345, fromLegacy: true });

        saveWatermark(newFile, 12400, { floor: 'L1', store_id: 'MELATI-BAWAH' });
        assert.strictEqual(fs.existsSync(`${newFile}.tmp`), false);
        assert.deepStrictEqual(readWatermark(newFile, legacyFile), { lastId: 12400, fromLegacy: false });

        // Test STATE_DIR resolution, auto-mkdir subfolder state/, dan fallback migrasi dari root
        const stateSubDir = resolveStateDir(tmpDir, './state');
        assert.strictEqual(stateSubDir, path.join(tmpDir, 'state'));
        assert.strictEqual(resolveStateDir(tmpDir, ''), tmpDir);
        const migratedTarget = path.join(stateSubDir, 'last_sync_state_member_L1.json');
        const fallbackRead = readWatermarkState(migratedTarget, [newFile, legacyFile]);
        assert.strictEqual(fallbackRead.lastId, 12400);
        assert.strictEqual(fallbackRead.fromLegacy, true);
        saveWatermark(migratedTarget, 12450, { floor: 'L1' });
        assert.strictEqual(fs.existsSync(migratedTarget), true);
        assert.strictEqual(readWatermarkState(migratedTarget, [newFile]).fromLegacy, false);

        // Test cap 500 failed invoices
        const manyFailed = Array.from({ length: 520 }, (_, i) => ({ invoice_no: `INV-${i}` }));
        recordFailedInvoices(failedFile, 'MELATI-BAWAH', manyFailed);
        const savedFailed = JSON.parse(fs.readFileSync(failedFile, 'utf8'));
        assert.strictEqual(savedFailed.length, 500);
        assert.strictEqual(savedFailed[0].invoice_no, 'INV-20');
        assert.strictEqual(savedFailed[499].invoice_no, 'INV-519');
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});

console.log(`\nSemua ${passed} tes lulus!`);
