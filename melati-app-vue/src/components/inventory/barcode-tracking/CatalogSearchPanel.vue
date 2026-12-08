<template>
  <section class="catalog-panel card border-0 shadow-sm rounded-4 overflow-hidden" :aria-labelledby="ids.title">
    <header class="card-header bg-white border-bottom py-3 px-3 px-md-4 d-flex flex-wrap justify-content-between align-items-center gap-2">
      <div class="d-flex align-items-center gap-2">
        <div class="header-icon-box" aria-hidden="true">
          <i class="bi bi-search fs-6"></i>
        </div>
        <div>
          <div class="d-flex align-items-center gap-2 flex-wrap">
            <h2 :id="ids.title" class="h6 mb-0 fw-bold text-dark">Cari Barang Inventori</h2>
            <!-- <span class="badge rounded-pill count-pill">
              {{ syncMeta.totalActiveCount.toLocaleString("id-ID") }} aktif
            </span> -->
            <span v-if="syncMeta.isDryRun" class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle rounded-pill">
              Dry-Run Offline ({{ syncMeta.effectiveFloor }})
            </span>
            <span v-else-if="syncMeta.effectiveFloor !== activeFloor" class="badge bg-info-subtle text-info-emphasis border border-info-subtle rounded-pill">
              Canary: {{ syncMeta.effectiveFloor }}
            </span>
          </div>
          <small class="text-secondary">Sinkron terakhir: {{ formattedLastSync }}</small>
        </div>
      </div>

      <div class="d-flex align-items-center gap-2 flex-wrap">
        <button
          type="button"
          class="catalog-help-btn"
          @click="openHelpModal"
        >
          <i class="bi bi-question-circle" aria-hidden="true"></i>
          <span>Cara Penggunaan</span>
        </button>

        <button
          type="button"
          class="catalog-sync-btn"
          :class="syncBtn.variant"
          :disabled="syncBtn.disabled"
          :aria-busy="syncing"
          :title="syncBtn.title"
          @click="refreshCatalog(true)"
        >
          <span v-if="syncing" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
          <i v-else class="bi catalog-sync-icon" :class="syncBtn.icon" aria-hidden="true"></i>
          <span>{{ syncBtn.label }}</span>
          <span v-if="syncBtn.showUpdateBadge" class="catalog-sync-badge">
            <span class="catalog-sync-dot" aria-hidden="true"></span>
            <span>Update</span>
          </span>
        </button>
      </div>
    </header>

    <div class="card-body p-3 p-md-4 d-flex flex-column gap-3">
      <p class="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
        {{ liveStatusMessage }}
      </p>

      <div v-if="syncError" class="alert alert-danger py-2 px-3 small border-0 rounded-3 mb-0" role="alert">
        <i class="bi bi-exclamation-triangle-fill me-1" aria-hidden="true"></i>
        {{ syncError }}
      </div>

      <!-- Single-row multi-attribute search bar -->
      <search class="d-block" :aria-labelledby="ids.filterLabel">
        <span :id="ids.filterLabel" class="visually-hidden">Filter Pencarian Inventori</span>
        <form class="filter-dock" @submit.prevent="applySearch">
          <div class="filter-field field-query">
            <label :for="ids.query" class="filter-label">Nama Barang / Barcode</label>
            <div class="search-box">
              <i class="bi bi-search search-icon" aria-hidden="true"></i>
              <input
                :id="ids.query"
                ref="searchInputRef"
                v-model="filters.query"
                name="query"
                type="search"
                class="form-control form-control-sm filter-input has-search-icon"
                placeholder="CARTIER, CM-007..."
                autocorrect="off"
                autocapitalize="none"
                spellcheck="false"
                enterkeyhint="search"
              />
              <button
                v-if="filters.query"
                type="button"
                class="clear-btn"
                aria-label="Hapus kata kunci"
                @click="clearQuery"
              >
                <i class="bi bi-x" aria-hidden="true"></i>
              </button>
            </div>
          </div>

          <div class="filter-field field-cat">
            <label :for="ids.category" class="filter-label">Kategori</label>
            <select :id="ids.category" v-model="filters.category" name="category" class="form-select form-select-sm filter-input">
              <option value="">Semua Kategori</option>
              <option v-for="cat in categoryOptions" :key="cat" :value="cat">{{ cat }}</option>
            </select>
          </div>

          <div class="filter-field field-loc">
            <label :for="ids.location" class="filter-label">Lokasi Fisik</label>
            <select :id="ids.location" v-model="filters.location" name="location" class="form-select form-select-sm filter-input">
              <option value="all_active">Semua Aktif</option>
              <option v-for="loc in locationOptions" :key="loc.key" :value="loc.key">{{ loc.label }}</option>
            </select>
          </div>

          <div class="filter-field field-kadar">
            <label :for="ids.kadar" class="filter-label">Kadar</label>
            <select :id="ids.kadar" v-model="filters.kadar" name="kadar" class="form-select form-select-sm filter-input">
              <option value="">Semua</option>
              <option v-for="k in filterOptions.kadars" :key="k" :value="k">{{ k }}K</option>
            </select>
          </div>

          <div class="filter-field field-num">
            <label :for="ids.beratMin" class="filter-label">Berat Min</label>
            <input
              :id="ids.beratMin"
              v-model="filters.beratMin"
              name="beratMin"
              type="number"
              step="0.01"
              min="0"
              inputmode="decimal"
              enterkeyhint="search"
              class="form-control form-control-sm filter-input tabular"
              placeholder="0.0"
            />
          </div>

          <div class="filter-field field-num">
            <label :for="ids.beratMax" class="filter-label">Berat Max</label>
            <input
              :id="ids.beratMax"
              v-model="filters.beratMax"
              name="beratMax"
              type="number"
              step="0.01"
              min="0"
              inputmode="decimal"
              enterkeyhint="search"
              class="form-control form-control-sm filter-input tabular"
              placeholder="99.9"
            />
          </div>

          <div class="filter-field field-size">
            <label :for="ids.size" class="filter-label">Size</label>
            <input
              :id="ids.size"
              v-model="filters.sizeQuery"
              name="sizeQuery"
              type="text"
              :list="ids.sizeList"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              enterkeyhint="search"
              class="form-control form-control-sm filter-input"
              placeholder="15 / 43cm"
            />
            <datalist :id="ids.sizeList">
              <option v-for="s in filterOptions.sizes" :key="s" :value="s"></option>
            </datalist>
          </div>

          <div class="field-actions">
            <button
              type="submit"
              class="btn btn-primary btn-sm fw-semibold px-3 submit-btn"
              :disabled="allActiveItems.length === 0"
            >
              <i class="bi bi-search me-1" aria-hidden="true"></i>Cari
            </button>
          </div>
        </form>
      </search>

      <!-- States & Results -->
      <div v-if="syncing && allActiveItems.length === 0" class="state-box">
        <div class="spinner-border text-primary" role="status">
          <span class="visually-hidden">Memuat index katalog</span>
        </div>
        <p class="mt-2 text-secondary small fw-semibold mb-0">Memuat index katalog barang...</p>
      </div>

      <div v-else-if="allActiveItems.length === 0" class="state-box">
        <i class="bi bi-box-seam fs-2 text-secondary d-block mb-2" aria-hidden="true"></i>
        <p class="text-secondary small mb-2">Index katalog lantai {{ syncMeta.effectiveFloor }} belum tersedia.</p>
        <button type="button" class="btn btn-sm btn-primary rounded-pill px-3" @click="refreshCatalog(true)">
          Muat Ulang Katalog
        </button>
      </div>

      <div v-else-if="!hasSubmittedSearch" class="state-box">
        <i class="bi bi-funnel fs-2 text-primary opacity-75 d-block mb-2" aria-hidden="true"></i>
        <p class="text-secondary small mb-0">
          Pilih <strong>Kategori</strong> dan <strong>Lokasi Fisik</strong> (atau isi kolom <strong>Nama Barang / Barcode</strong>), lalu klik <strong>Cari</strong>.
        </p>
      </div>

      <div v-else-if="filteredItems.length === 0" class="state-box">
        <i class="bi bi-search fs-2 text-secondary d-block mb-2" aria-hidden="true"></i>
        <p class="text-secondary small mb-2">Tidak ada barang aktif yang cocok dengan kombinasi filter tersebut.</p>
        <button type="button" class="btn btn-sm btn-outline-secondary rounded-pill px-3" @click="resetFilters">
          Reset Filter
        </button>
      </div>

      <div v-else>
        <div class="results-summary-bar">
          <div class="summary-metrics">
            <div class="summary-icon-box" aria-hidden="true">
              <i class="bi bi-layers-fill"></i>
            </div>
            <div class="summary-count-group">
              <span class="summary-lead">Ditemukan</span>
              <span class="summary-count-num tabular">{{ displayedItems.length.toLocaleString("id-ID") }}</span>
              <span class="summary-unit-pill">pcs</span>
              <span v-if="activeBreakdownFilter" class="summary-lead">
                dari {{ filteredItems.length.toLocaleString("id-ID") }}
              </span>
            </div>

            <template v-if="isDesktop">
              <span class="summary-divider summary-metrics-divider" aria-hidden="true"></span>
              <div
                class="view-mode-switch"
                role="group"
                aria-label="Mode tampilan hasil pencarian"
              >
                <button
                  type="button"
                  class="view-mode-btn"
                  :class="{ active: viewMode === 'table' }"
                  :aria-pressed="viewMode === 'table'"
                  title="Tampilan Tabel"
                  @click="setViewMode('table')"
                >
                  <i class="bi bi-table" aria-hidden="true"></i>
                  <span>Tabel</span>
                </button>
                <button
                  type="button"
                  class="view-mode-btn"
                  :class="{ active: viewMode === 'grid' }"
                  :aria-pressed="viewMode === 'grid'"
                  title="Tampilan Grid Gambar"
                  @click="setViewMode('grid')"
                >
                  <i class="bi bi-grid-fill" aria-hidden="true"></i>
                  <span>Grid</span>
                </button>
              </div>
            </template>
          </div>

          <div class="summary-controls">
            <span v-if="isDirtySinceSearch" class="summary-dirty-pill">
              <i class="bi bi-exclamation-triangle-fill" aria-hidden="true"></i>
              <span>Filter berubah · klik Cari</span>
            </span>

            <button
              v-if="breakdownSummary"
              type="button"
              class="summary-toggle-btn"
              :class="{ active: showBreakdown }"
              :aria-expanded="showBreakdown"
              :aria-controls="ids.breakdown"
              @click="showBreakdown = !showBreakdown"
            >
              <i class="bi bi-bar-chart-fill" aria-hidden="true"></i>
              <span>Ringkasan Stok</span>
            </button>

            <button
              type="button"
              class="summary-reset-btn"
              @click="resetFilters"
            >
              <i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i>
              <span>Reset</span>
            </button>
          </div>
        </div>

        <section
          v-if="breakdownSummary && showBreakdown"
          :id="ids.breakdown"
          class="breakdown-panel"
          :aria-label="`Ringkasan stok ${breakdownSummary.category}`"
        >
          <div class="breakdown-header">
            <div class="breakdown-title-group">
              <span class="breakdown-icon" aria-hidden="true">
                <i class="bi bi-bar-chart-steps"></i>
              </span>
              <div>
                <h3 class="breakdown-title">Ringkasan {{ breakdownSummary.category }}</h3>
                <span class="breakdown-subtitle">{{ breakdownSubtitle }}</span>
              </div>
            </div>

            <div class="breakdown-header-actions">
              <button
                v-if="activeBreakdownFilter"
                type="button"
                class="breakdown-active-pill"
                @click="activeBreakdownFilter = null; currentPage = 1"
              >
                <span>Filter: {{ activeBreakdownFilter.label }}</span>
                <i class="bi bi-x-lg" aria-hidden="true"></i>
              </button>
              <span v-else class="breakdown-hint">Klik item untuk filter daftar</span>
            </div>
          </div>

          <div class="breakdown-grid" :class="{ 'is-five-cols': breakdownSummary.mode === 'ring_size' || breakdownSummary.mode === 'model' }">
            <template v-if="breakdownSummary.mode === 'model_length'">
              <article
                v-for="row in breakdownSummary.rows"
                :key="row.key"
                class="breakdown-tile breakdown-model-card"
                :class="{ active: isBreakdownFilterActive(row.filter) }"
              >
                <button
                  type="button"
                  class="breakdown-model-btn"
                  :class="{ active: isBreakdownFilterActive(row.filter) }"
                  :aria-pressed="isBreakdownFilterActive(row.filter)"
                  @click="toggleBreakdownFilter(row.filter)"
                >
                  <div class="breakdown-row-top">
                    <span class="breakdown-row-label">{{ row.label }}</span>
                    <span class="breakdown-row-meta tabular">
                      <span class="breakdown-count-pill">{{ row.count.toLocaleString("id-ID") }} pcs</span>
                      <span class="breakdown-row-pct">{{ row.pct }}%</span>
                    </span>
                  </div>
                  <span class="breakdown-bar-track" aria-hidden="true">
                    <span class="breakdown-bar-fill" :style="{ '--bar-w': `${row.barPct}%` }"></span>
                  </span>
                </button>

                <div class="breakdown-length-chips">
                  <button
                    v-for="len in row.lengths"
                    :key="len.key"
                    type="button"
                    class="breakdown-length-chip"
                    :class="{ active: isBreakdownFilterActive(len.filter) }"
                    :aria-pressed="isBreakdownFilterActive(len.filter)"
                    @click="toggleBreakdownFilter(len.filter)"
                  >
                    <span>{{ len.label }}</span>
                    <span class="breakdown-chip-count tabular">{{ len.count.toLocaleString("id-ID") }}</span>
                  </button>
                </div>
              </article>
            </template>

            <template v-else>
              <button
                v-for="row in breakdownSummary.rows"
                :key="row.key"
                type="button"
                class="breakdown-tile breakdown-tile-btn"
                :class="{ active: isBreakdownFilterActive(row.filter) }"
                :aria-pressed="isBreakdownFilterActive(row.filter)"
                @click="toggleBreakdownFilter(row.filter)"
              >
                <div class="breakdown-row-top">
                  <span class="breakdown-row-label">{{ row.label }}</span>
                  <span class="breakdown-row-meta tabular">
                    <span class="breakdown-count-pill">{{ row.count.toLocaleString("id-ID") }} pcs</span>
                    <span class="breakdown-row-pct">{{ row.pct }}%</span>
                  </span>
                </div>
                <span class="breakdown-bar-track" aria-hidden="true">
                  <span class="breakdown-bar-fill" :style="{ '--bar-w': `${row.barPct}%` }"></span>
                </span>
              </button>
            </template>

            <button
              v-if="breakdownSummary.otherFilter"
              type="button"
              class="breakdown-other-btn breakdown-grid-span"
              :class="{ active: isBreakdownFilterActive(breakdownSummary.otherFilter) }"
              :aria-pressed="isBreakdownFilterActive(breakdownSummary.otherFilter)"
              @click="toggleBreakdownFilter(breakdownSummary.otherFilter)"
            >
              <span class="breakdown-other-text">
                <i class="bi bi-layers" aria-hidden="true"></i>
                <span>
                  + {{ breakdownSummary.otherModelsCount }} model lain
                  (total {{ breakdownSummary.otherItemsCount.toLocaleString("id-ID") }} pcs)
                </span>
              </span>
              <span class="breakdown-other-action">
                {{ isBreakdownFilterActive(breakdownSummary.otherFilter) ? "Filter aktif · Lepas" : "Tampilkan" }}
                <i class="bi bi-arrow-right-short" aria-hidden="true"></i>
              </span>
            </button>

            <p v-if="breakdownSummary.missingDetailsOnly" class="breakdown-footnote breakdown-grid-span">
              Detail nama/ukuran kategori ini belum tersedia di index desktop (menampilkan sub-tipe barang).
            </p>
          </div>
        </section>

        <div
          v-if="effectiveViewMode === 'table'"
          tabindex="0"
          role="region"
          :aria-labelledby="ids.caption"
          class="catalog-table-wrapper"
        >
          <table class="table table-hover align-middle mb-0 catalog-table">
            <caption :id="ids.caption" class="visually-hidden">Hasil pencarian katalog barang inventori</caption>
            <thead>
              <tr>
                <th scope="col" class="text-center" style="width: 66px;">Foto</th>
                <th scope="col">Barcode</th>
                <th scope="col">Nama Barang</th>
                <th scope="col">Lokasi</th>
                <th scope="col" class="text-end">Berat</th>
                <th scope="col" class="text-end">Kadar</th>
                <th scope="col">Size</th>
                <th scope="col">Pabrik</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="item in paged.items"
                :key="item.barcode"
                class="catalog-row"
                @click="openPreview(item)"
              >
                <td class="cell-foto text-center">
                  <img
                    v-if="item.photoUrl && !brokenPhotos[item.barcode]"
                    :src="item.photoUrl"
                    :alt="item.n || item.barcode"
                    width="46"
                    height="46"
                    loading="lazy"
                    decoding="async"
                    class="rounded-3 border catalog-thumb"
                    @error="markBroken(item.barcode)"
                  />
                  <div v-else class="catalog-thumb-placeholder rounded-3 border bg-light text-secondary d-inline-flex align-items-center justify-content-center" aria-hidden="true">
                    <i class="bi bi-image"></i>
                  </div>
                </td>
                <td class="cell-barcode">
                  <div class="d-flex align-items-center gap-1">
                    <span class="font-monospace fw-bold small px-2 py-0.5 rounded bg-light border text-dark tabular">
                      {{ item.barcode }}
                    </span>
                    <button
                      type="button"
                      class="btn btn-link btn-sm p-1 text-secondary border-0 copy-btn"
                      :aria-label="copiedBarcode === item.barcode ? `Barcode ${item.barcode} disalin` : `Salin barcode ${item.barcode}`"
                      @click.stop="copyBarcode(item.barcode)"
                    >
                      <i :class="copiedBarcode === item.barcode ? 'bi bi-check2 text-success' : 'bi bi-clipboard'" aria-hidden="true"></i>
                    </button>
                  </div>
                  <div class="text-secondary" style="font-size: 0.72rem;">{{ item.category || "-" }}</div>
                </td>
                <td class="cell-nama">
                  <button
                    type="button"
                    class="item-title-btn"
                    aria-description="Buka pratinjau foto dan detail barang"
                    @click.stop="openPreview(item)"
                  >
                    {{ item.n || "-" }}
                  </button>
                  <span v-if="!item.hasDetail" class="badge bg-warning-subtle text-warning-emphasis d-inline-block mt-1" style="font-size: 0.7rem;">
                    Menunggu sync detail desktop
                  </span>
                </td>
                <td class="cell-attr cell-lokasi">
                  <span class="badge bg-primary-subtle text-primary-emphasis border border-primary-subtle rounded-pill fw-semibold">
                    {{ getLocLabel(item.location) }}
                  </span>
                </td>
                <td class="cell-attr cell-berat text-end small fw-semibold text-nowrap tabular">{{ formatWeight(item.b) }}</td>
                <td class="cell-attr cell-kadar text-end small fw-semibold text-nowrap tabular">{{ formatKadar(item.k) }}</td>
                <td class="cell-attr cell-size small">{{ item.s || "-" }}</td>
                <td class="cell-attr cell-pabrik small text-secondary">{{ item.p || "-" }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div
          v-else
          role="region"
          :aria-labelledby="ids.caption"
          class="catalog-grid"
        >
          <p :id="ids.caption" class="visually-hidden">Hasil pencarian katalog barang inventori (grid gambar)</p>
          <article
            v-for="item in paged.items"
            :key="item.barcode"
            class="catalog-grid-card"
          >
            <img
              v-if="item.photoUrl && !brokenPhotos[item.barcode]"
              :src="item.photoUrl"
              :alt="item.n || item.barcode"
              width="240"
              height="240"
              loading="lazy"
              decoding="async"
              class="grid-card-media"
              @error="markBroken(item.barcode)"
            />
            <div v-else class="grid-card-media grid-card-placeholder" aria-hidden="true">
              <i class="bi bi-image"></i>
              <span>Tanpa Foto</span>
            </div>

            <div class="grid-card-body">
              <button
                type="button"
                class="grid-card-title-btn"
                aria-description="Buka pratinjau foto dan detail barang"
                @click="openPreview(item)"
              >
                {{ item.n || "-" }}
              </button>

              <p class="grid-card-specs tabular">
                <span>{{ formatKadar(item.k) }}</span>
                <span aria-hidden="true">&middot;</span>
                <span>{{ formatWeight(item.b) }}</span>
                <template v-if="!item.hasDetail">
                  <span aria-hidden="true">&middot;</span>
                  <span class="text-warning-emphasis">Belum sync</span>
                </template>
              </p>
            </div>

            <footer class="grid-card-footer">
              <span class="grid-card-barcode font-monospace tabular">{{ item.barcode }}</span>
              <span class="grid-card-loc">{{ getLocLabel(item.location) }}</span>
              <button
                type="button"
                class="btn btn-link btn-sm p-1 text-secondary border-0 copy-btn grid-card-copy"
                :aria-label="copiedBarcode === item.barcode ? `Barcode ${item.barcode} disalin` : `Salin barcode ${item.barcode}`"
                @click.stop="copyBarcode(item.barcode)"
              >
                <i :class="copiedBarcode === item.barcode ? 'bi bi-check2 text-success' : 'bi bi-clipboard'" aria-hidden="true"></i>
              </button>
            </footer>
          </article>
        </div>

        <div class="d-flex justify-content-between align-items-center mt-3 flex-wrap gap-2">
          <div class="d-flex align-items-center gap-2 small text-secondary tabular">
            <label :for="ids.pageSize" class="visually-hidden">Jumlah item per halaman</label>
            <select :id="ids.pageSize" v-model.number="pageSize" name="pageSize" class="form-select form-select-sm rounded-pill w-auto">
              <option :value="15">15</option>
              <option :value="25">25</option>
              <option :value="50">50</option>
              <option :value="100">100</option>
            </select>
            <span>
              Menampilkan <strong>{{ paged.rangeStart }}</strong> – <strong>{{ paged.rangeEnd }}</strong> dari
              <strong>{{ paged.totalItems.toLocaleString("id-ID") }} pcs</strong>
            </span>
          </div>

          <nav v-if="paged.totalPages > 1" aria-label="Navigasi halaman cari barang">
            <ul class="pagination pagination-sm mb-0 gap-1">
              <li class="page-item" :class="{ disabled: paged.page === 1 }">
                <button type="button" class="page-link rounded-pill" aria-label="Halaman pertama" :disabled="paged.page === 1" @click="currentPage = 1">
                  <i class="bi bi-chevron-double-left" aria-hidden="true"></i>
                </button>
              </li>
              <li class="page-item" :class="{ disabled: paged.page === 1 }">
                <button type="button" class="page-link rounded-pill" aria-label="Halaman sebelumnya" :disabled="paged.page === 1" @click="currentPage = paged.page - 1">
                  <i class="bi bi-chevron-left" aria-hidden="true"></i>
                </button>
              </li>
              <li
                v-for="(p, idx) in visiblePages"
                :key="idx"
                class="page-item"
                :class="{ active: p === paged.page, disabled: p === '...' }"
              >
                <span v-if="p === '...'" class="page-link border-0 bg-transparent text-secondary" aria-hidden="true">...</span>
                <button
                  v-else
                  type="button"
                  class="page-link rounded-pill tabular"
                  :aria-current="p === paged.page ? 'page' : undefined"
                  @click="currentPage = p"
                >
                  {{ p }}
                </button>
              </li>
              <li class="page-item" :class="{ disabled: paged.page === paged.totalPages }">
                <button type="button" class="page-link rounded-pill" aria-label="Halaman berikutnya" :disabled="paged.page === paged.totalPages" @click="currentPage = paged.page + 1">
                  <i class="bi bi-chevron-right" aria-hidden="true"></i>
                </button>
              </li>
              <li class="page-item" :class="{ disabled: paged.page === paged.totalPages }">
                <button type="button" class="page-link rounded-pill" aria-label="Halaman terakhir" :disabled="paged.page === paged.totalPages" @click="currentPage = paged.totalPages">
                  <i class="bi bi-chevron-double-right" aria-hidden="true"></i>
                </button>
              </li>
            </ul>
          </nav>
        </div>
      </div>
    </div>

    <BarcodePhotoPreviewModal :item="previewItem" @close="previewItem = null" />

    <dialog
      ref="helpDialogRef"
      class="catalog-help-dialog"
      closedby="any"
      :aria-labelledby="ids.helpTitle"
      @close="onHelpDialogClose"
    >
      <header class="help-dialog-header">
        <div class="help-dialog-heading">
          <span class="help-dialog-icon" aria-hidden="true">
            <i class="bi bi-lightbulb"></i>
          </span>
          <h1 :id="ids.helpTitle" class="help-dialog-title">Cara Mencari Barang</h1>
        </div>
        <button
          type="button"
          class="help-close-icon-btn"
          aria-label="Tutup panduan"
          @click="closeHelpModal"
        >
          <i class="bi bi-x-lg" aria-hidden="true"></i>
        </button>
      </header>

      <div class="help-dialog-body">
        <ol class="help-steps">
          <li>
            <strong>Mulai Pencarian:</strong> Pilih <strong>Kategori</strong> + <strong>Lokasi Fisik</strong> (mis. <em>GELANG</em> + <em>Display</em>), atau isi <strong>Nama Barang</strong>, lalu klik <strong>Cari</strong>.
          </li>
          <li>
            <strong>Filter Lebih Spesifik :</strong> Gunakan <strong>Kadar</strong>, <strong>Berat Min/Max</strong>, atau <strong>Size</strong> (bisa ketik angka, koma/titik, maupun akhiran <code>cm</code>, mis. <code>15</code>, <code>5.4</code>, <code>43cm</code>, <code>16-17</code>).
          </li>
          <li>
            <strong>Lihat Foto &amp; Ringkasan:</strong> Klik nama/kartu barang untuk memperbesar foto &amp; detail lengkap. Di desktop tersedia tombol <strong>Tabel / Grid</strong> dan <strong>Ringkasan Stok</strong> untuk filter cepat per ukuran/model.
          </li>
        </ol>
      </div>

      <form method="dialog" class="help-dialog-footer">
        <button type="submit" class="btn btn-primary btn-sm px-3 fw-semibold" autofocus>
          Mengerti
        </button>
      </form>
    </dialog>
  </section>
</template>

<script setup>
import { computed, onMounted, onUnmounted, reactive, ref, useId, watch } from "vue";
import { useAlert } from "@/composables/useAlert";
import { formatLocationLabel } from "@/services/inventory-setting-service";
import {
  catalogRevision,
  getActiveCatalogItems,
  getCatalogFilterOptions,
  getCatalogSyncMeta,
  isCatalogStockStampSynced,
  searchCatalogItems,
  syncCatalogIndex,
} from "@/services/catalog-index-service";
import {
  buildCatalogBreakdown,
  canonicalizeLocation,
  formatKadar,
  formatWeight,
  matchesCatalogBreakdownFilter,
  validateCatalogSearchFilters,
} from "@/utils/catalog-search";
import { getVisiblePages, paginateItems } from "@/utils/pagination";
import BarcodePhotoPreviewModal from "@/components/inventory/BarcodePhotoPreviewModal.vue";

const HALA_TYPE_LABELS = {
  KA: "Kalung",
  LA: "Liontin",
  AN: "Anting",
  CA: "Cincin",
  SA: "Giwang",
  GA: "Gelang",
};

const props = defineProps({
  activeFloor: { type: String, default: "L1" },
  tableRows: { type: Array, default: () => [] },
  cards: { type: Array, default: () => [] },
  stockStamp: { type: Object, default: () => ({ expectedMinAtMs: 0, stampValue: "" }) },
});
const CATALOG_STAMP_KEY = "catalog_all";

const { toast } = useAlert();
const uid = useId();
const ids = {
  title: `${uid}-title`,
  filterLabel: `${uid}-filter`,
  query: `${uid}-query`,
  category: `${uid}-cat`,
  location: `${uid}-loc`,
  kadar: `${uid}-kadar`,
  beratMin: `${uid}-bmin`,
  beratMax: `${uid}-bmax`,
  size: `${uid}-size`,
  sizeList: `${uid}-slist`,
  caption: `${uid}-caption`,
  pageSize: `${uid}-psize`,
  breakdown: `${uid}-breakdown`,
  helpTitle: `${uid}-help-title`,
};

const VIEW_MODE_STORAGE_KEY = "melati_catalog_search_view_mode";
function readStoredViewMode() {
  try {
    return localStorage.getItem(VIEW_MODE_STORAGE_KEY) === "grid" ? "grid" : "table";
  } catch {
    return "table";
  }
}

const searchInputRef = ref(null);
const syncing = ref(false);
const syncError = ref("");
const currentPage = ref(1);
const pageSize = ref(15);
const viewMode = ref(readStoredViewMode());
const isDesktop = ref(true);
const copiedBarcode = ref("");
const previewItem = ref(null);
const helpDialogRef = ref(null);
const brokenPhotos = reactive({});
const appliedFilters = ref(null);
const showBreakdown = ref(true);
const activeBreakdownFilter = ref(null);
let copyTimer = null;
let desktopMql = null;
let helpPressedOutside = false;

const effectiveViewMode = computed(() => (isDesktop.value ? viewMode.value : "table"));

function setViewMode(nextMode) {
  const normalized = nextMode === "grid" ? "grid" : "table";
  viewMode.value = normalized;
  try {
    localStorage.setItem(VIEW_MODE_STORAGE_KEY, normalized);
  } catch {
    // Ignore storage quota or private mode errors
  }
}

function handleDesktopMediaChange(e) {
  isDesktop.value = e.matches;
}

const filters = reactive({
  query: "",
  location: "all_active",
  category: "",
  kadar: "",
  beratMin: "",
  beratMax: "",
  sizeQuery: "",
});

const syncMeta = computed(() => {
  catalogRevision.value;
  return getCatalogSyncMeta(props.activeFloor);
});

const hasPendingStockUpdate = computed(() => {
  if (syncing.value) return false;
  const expectedMs = Number(props.stockStamp?.expectedMinAtMs) || 0;
  const stampVal = String(props.stockStamp?.stampValue || "");
  if (!stampVal && !(expectedMs > 0)) return false;
  return !isCatalogStockStampSynced(props.activeFloor, CATALOG_STAMP_KEY, stampVal, expectedMs);
});

const syncBtn = computed(() => {
  if (syncing.value) {
    return {
      variant: "is-syncing",
      disabled: true,
      icon: "",
      label: "Menyinkronkan...",
      showUpdateBadge: false,
      title: "Sedang menyinkronkan index katalog dengan server",
    };
  }
  if (syncError.value) {
    return {
      variant: "is-error",
      disabled: false,
      icon: "bi-arrow-clockwise",
      label: "Coba Lagi",
      showUpdateBadge: false,
      title: "Sinkronisasi terakhir gagal — klik untuk mencoba ulang",
    };
  }
  if (hasPendingStockUpdate.value) {
    return {
      variant: "is-pending",
      disabled: false,
      icon: "bi-arrow-clockwise",
      label: "Refresh Data",
      showUpdateBadge: true,
      title: "Ada transaksi atau mutasi stok baru — klik untuk menyegarkan daftar",
    };
  }
  return {
    variant: "is-synced",
    disabled: true,
    icon: "bi-check-circle-fill",
    label: "Data Sesuai",
    showUpdateBadge: false,
    title: "Data katalog sudah sesuai dengan stok terbaru",
  };
});

const allActiveItems = computed(() => {
  catalogRevision.value;
  return getActiveCatalogItems(props.activeFloor);
});

const filterOptions = computed(() => getCatalogFilterOptions(allActiveItems.value));

const locationOptions = computed(() => {
  const map = new Map();
  props.tableRows.forEach((r) => {
    const key = canonicalizeLocation(r.key);
    if (!key || key === "sistem_baru") return;
    map.set(key, r.label || formatLocationLabel(key, props.tableRows));
  });
  if (map.size === 0) {
    allActiveItems.value.forEach((it) => {
      if (it.location && it.location !== "sistem_baru" && !map.has(it.location)) {
        map.set(it.location, formatLocationLabel(it.location, props.tableRows));
      }
    });
  }
  return [...map.entries()].map(([key, label]) => ({ key, label }));
});

const categoryOptions = computed(() => {
  const set = new Set();
  props.cards.forEach((c) => {
    if (c.id && c.enabled !== false && c.type !== "computer") {
      set.add(String(c.id).trim().toUpperCase());
    }
  });
  if (set.size === 0) {
    filterOptions.value.categories.forEach((cat) => set.add(cat));
  }
  return [...set].sort((a, b) => a.localeCompare(b, "id"));
});

const hasSubmittedSearch = computed(() => appliedFilters.value !== null);
const filteredItems = computed(() =>
  appliedFilters.value ? searchCatalogItems(allActiveItems.value, appliedFilters.value) : []
);

const breakdownSummary = computed(() => {
  const cat = appliedFilters.value?.category;
  if (!cat || filteredItems.value.length === 0) return null;
  return buildCatalogBreakdown(filteredItems.value, cat, {
    detailTypeLabels: HALA_TYPE_LABELS,
  });
});

const breakdownSubtitle = computed(() => {
  const summary = breakdownSummary.value;
  if (!summary) return "";
  const loc = appliedFilters.value?.location;
  const locLabel = !loc || loc === "all_active" ? "Semua Lokasi Aktif" : getLocLabel(loc);
  if (summary.mode === "ring_size") return `Ukuran siap di ${locLabel}`;
  if (summary.mode === "model_length") return `Top ${summary.rows.length} model · rincian panjang (${locLabel})`;
  if (summary.mode === "model") return `Top ${summary.rows.length} model terbanyak (${locLabel})`;
  return `Rincian sub-tipe (${locLabel})`;
});

const displayedItems = computed(() => {
  if (!activeBreakdownFilter.value) return filteredItems.value;
  return filteredItems.value.filter((item) => matchesCatalogBreakdownFilter(item, activeBreakdownFilter.value));
});

const isDirtySinceSearch = computed(() => {
  const af = appliedFilters.value;
  if (!af) return false;
  return (
    String(filters.query || "").trim() !== String(af.query || "").trim() ||
    filters.location !== af.location ||
    filters.category !== af.category ||
    String(filters.kadar ?? "") !== String(af.kadar ?? "") ||
    String(filters.beratMin ?? "") !== String(af.beratMin ?? "") ||
    String(filters.beratMax ?? "") !== String(af.beratMax ?? "") ||
    String(filters.sizeQuery || "").trim() !== String(af.sizeQuery || "").trim()
  );
});

const liveStatusMessage = computed(() => {
  if (!hasSubmittedSearch.value) return "";
  if (displayedItems.value.length === 0) {
    return "Tidak ada barang aktif yang cocok dengan filter pencarian.";
  }
  return `Ditemukan ${displayedItems.value.length.toLocaleString("id-ID")} pcs barang aktif.`;
});

const paged = computed(() => paginateItems(displayedItems.value, currentPage.value, pageSize.value));
const visiblePages = computed(() => getVisiblePages(paged.value.page, paged.value.totalPages));

const formattedLastSync = computed(() => {
  const ts = syncMeta.value.lastCheckedAt;
  return ts ? new Date(ts).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) : "Belum sinkron";
});

watch(pageSize, () => {
  currentPage.value = 1;
});

watch(filteredItems, () => {
  if (activeBreakdownFilter.value && displayedItems.value.length === 0) {
    activeBreakdownFilter.value = null;
  }
});

function getLocLabel(locKey) {
  return formatLocationLabel(locKey, props.tableRows);
}

function applySearch() {
  const check = validateCatalogSearchFilters(filters);
  if (!check.valid) {
    toast(check.reason, "info");
    return;
  }
  currentPage.value = 1;
  activeBreakdownFilter.value = null;
  appliedFilters.value = { ...filters };
}

function isBreakdownFilterActive(candidate) {
  const cur = activeBreakdownFilter.value;
  if (!cur || !candidate || cur.kind !== candidate.kind) return false;
  if (cur.kind === "modelSize") {
    return cur.modelKey === candidate.modelKey && cur.sizeKey === candidate.sizeKey;
  }
  return cur.key === candidate.key;
}

function toggleBreakdownFilter(candidate) {
  activeBreakdownFilter.value = isBreakdownFilterActive(candidate) ? null : candidate;
  currentPage.value = 1;
}

function clearQuery() {
  filters.query = "";
  searchInputRef.value?.focus();
}

function resetFilters() {
  Object.assign(filters, {
    query: "",
    location: "all_active",
    category: "",
    kadar: "",
    beratMin: "",
    beratMax: "",
    sizeQuery: "",
  });
  activeBreakdownFilter.value = null;
  appliedFilters.value = null;
  currentPage.value = 1;
}

function markBroken(barcode) {
  brokenPhotos[barcode] = true;
}

function copyBarcode(barcode) {
  navigator.clipboard?.writeText(barcode);
  copiedBarcode.value = barcode;
  toast("Barcode disalin");
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    if (copiedBarcode.value === barcode) copiedBarcode.value = "";
  }, 1500);
}

function openPreview(item) {
  previewItem.value = { ...item, locationLabel: getLocLabel(item.location) };
}

function openHelpModal() {
  const dialog = helpDialogRef.value;
  if (dialog && !dialog.open) {
    dialog.showModal();
  }
}

function closeHelpModal() {
  helpDialogRef.value?.close();
}

function onHelpDialogClose() {
  if (helpDialogRef.value) {
    helpDialogRef.value.returnValue = "";
  }
  helpPressedOutside = false;
}

function isOutsideHelpDialog(event, dialog) {
  const rect = dialog.getBoundingClientRect();
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  );
}

function onHelpPointerDown(event) {
  const dialog = helpDialogRef.value;
  if (!dialog || !dialog.open) return;
  helpPressedOutside = isOutsideHelpDialog(event, dialog);
}

function onHelpPointerUp(event) {
  const dialog = helpDialogRef.value;
  if (!dialog || !dialog.open) return;
  if (helpPressedOutside && isOutsideHelpDialog(event, dialog)) {
    dialog.close();
  }
  helpPressedOutside = false;
}

async function refreshCatalog(force = false) {
  syncing.value = true;
  syncError.value = "";
  try {
    await syncCatalogIndex(props.activeFloor, {
      force,
      expectedMinAtMs: Number(props.stockStamp?.expectedMinAtMs) || 0,
      stockStampKey: CATALOG_STAMP_KEY,
      stockStampValue: String(props.stockStamp?.stampValue || ""),
    });
    Object.keys(brokenPhotos).forEach((k) => delete brokenPhotos[k]);
  } catch (err) {
    syncError.value = err?.message || "Gagal menyinkronkan index katalog.";
  } finally {
    syncing.value = false;
  }
}

watch(
  () => props.activeFloor,
  () => {
    activeBreakdownFilter.value = null;
    appliedFilters.value = null;
    currentPage.value = 1;
    refreshCatalog(false);
  }
);

onMounted(() => {
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    desktopMql = window.matchMedia("(min-width: 768px)");
    isDesktop.value = desktopMql.matches;
    desktopMql.addEventListener("change", handleDesktopMediaChange);
  }
  const helpDialog = helpDialogRef.value;
  if (helpDialog && typeof HTMLDialogElement !== "undefined" && !("closedBy" in HTMLDialogElement.prototype)) {
    helpDialog.addEventListener("pointerdown", onHelpPointerDown);
    helpDialog.addEventListener("pointerup", onHelpPointerUp);
  }
  refreshCatalog(false);
});
onUnmounted(() => {
  clearTimeout(copyTimer);
  desktopMql?.removeEventListener("change", handleDesktopMediaChange);
  const helpDialog = helpDialogRef.value;
  if (helpDialog) {
    helpDialog.removeEventListener("pointerdown", onHelpPointerDown);
    helpDialog.removeEventListener("pointerup", onHelpPointerUp);
  }
});
</script>

<style scoped>
.catalog-panel {
  container: catalog-panel / inline-size;
  --summary-accent: #3f37c9;
  --summary-accent-deep: #1e1b4b;
  --summary-accent-ink: #312e81;
  --summary-tint-start: #f8faff;
  --summary-tint-end: #eef2ff;
  --summary-border: rgba(63, 55, 201, 0.34);
  border: 1px solid rgba(15, 23, 42, 0.08) !important;
}

.header-icon-box {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: #eef2ff;
  border: 1px solid rgba(63, 55, 201, 0.2);
  color: #3f37c9;
  flex-shrink: 0;
}

.count-pill {
  background: #eef2ff;
  border: 1px solid rgba(63, 55, 201, 0.2);
  color: #312e81;
  font-variant-numeric: tabular-nums;
}

/* ─── Header Sync Status & Help Button ───────────────────────────── */
.catalog-help-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  min-block-size: 36px;
  min-inline-size: 24px;
  padding-block: 0.375rem;
  padding-inline: 0.85rem;
  border: 1px solid #cbd5e1;
  border-radius: 999px;
  background: #ffffff;
  color: #1e293b;
  font-size: 0.8125rem;
  font-weight: 600;
  line-height: 1.25;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease;
}

.catalog-sync-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  min-block-size: 36px;
  min-inline-size: 24px;
  padding-block: 0.375rem;
  padding-inline: 0.875rem;
  border: 1px solid transparent;
  border-radius: 999px;
  font-size: 0.8125rem;
  font-weight: 600;
  line-height: 1.25;
  white-space: nowrap;
  transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease;
}

.catalog-sync-btn.is-synced {
  background: #ecfdf5;
  border-color: rgba(5, 150, 105, 0.28);
  color: #065f46;
  cursor: default;
}

.catalog-sync-btn.is-synced .catalog-sync-icon {
  color: #059669;
}

.catalog-sync-btn.is-syncing {
  background: #eef2ff;
  border-color: rgba(63, 55, 201, 0.24);
  color: #312e81;
  cursor: wait;
}

.catalog-sync-btn.is-error {
  background: #fef2f2;
  border-color: rgba(220, 38, 38, 0.3);
  color: #991b1b;
  cursor: pointer;
}

.catalog-sync-btn.is-pending {
  --sync-grad-start: #3f37c9;
  --sync-grad-end: #4361ee;
  background-color: var(--sync-grad-start);
  background-image: linear-gradient(135deg, var(--sync-grad-start) 0%, var(--sync-grad-end) 100%);
  border-color: rgba(30, 27, 75, 0.16);
  color: #ffffff;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.24),
    0 4px 12px -2px rgba(63, 55, 201, 0.34);
  cursor: pointer;
}

@supports (background: linear-gradient(in oklab, white, black)) {
  .catalog-sync-btn.is-pending {
    background-image: linear-gradient(135deg in oklab, var(--sync-grad-start) 0%, var(--sync-grad-end) 100%);
  }
}

.catalog-sync-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding-block: 0.14rem;
  padding-inline: 0.48rem;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.26);
  border: 1px solid rgba(255, 255, 255, 0.22);
  color: #ffffff;
  font-size: 0.6875rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1.2;
}

.catalog-sync-dot {
  inline-size: 6px;
  block-size: 6px;
  border-radius: 50%;
  background: #fde047;
  flex-shrink: 0;
}

@media (hover: hover) {
  .catalog-help-btn:hover {
    background: #eef2ff;
    border-color: var(--summary-border);
    color: var(--summary-accent-ink);
  }

  .catalog-sync-btn.is-pending:hover:not(:disabled) {
    --sync-grad-start: #342faa;
    --sync-grad-end: #3751d4;
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.28),
      0 6px 16px -2px rgba(63, 55, 201, 0.42);
  }

  .catalog-sync-btn.is-error:hover:not(:disabled) {
    background: #fee2e2;
    border-color: rgba(220, 38, 38, 0.45);
  }
}

@media (prefers-reduced-motion: no-preference) {
  .catalog-sync-btn {
    transition:
      transform 0.16s ease,
      box-shadow 0.16s ease,
      background-color 0.16s ease,
      border-color 0.16s ease,
      color 0.16s ease;
  }

  .catalog-sync-icon {
    transition: transform 0.22s ease;
  }

  .catalog-sync-btn.is-pending:hover:not(:disabled) {
    transform: translateY(-1px);
  }

  .catalog-sync-btn.is-pending:active:not(:disabled) {
    transform: translateY(0);
  }

  .catalog-sync-btn.is-pending:hover:not(:disabled) .catalog-sync-icon {
    transform: rotate(45deg);
  }

  .catalog-sync-dot {
    animation: sync-dot-pulse 2.2s ease-in-out infinite;
  }
}

@keyframes sync-dot-pulse {
  0%, 100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.55;
    transform: scale(0.8);
  }
}

/* ─── Single-Row Responsive Filter Bar ───────────────────────────── */
.filter-dock {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.55rem 0.6rem;
  padding: 0.75rem;
  border-radius: 0.75rem;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  align-items: end;
}

.field-query,
.field-actions {
  grid-column: span 2;
}

@container catalog-panel (inline-size >= 560px) {
  .filter-dock {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
  .field-query { grid-column: span 3; }
  .field-cat, .field-loc { grid-column: span 3; }
  .field-kadar, .field-num, .field-size { grid-column: span 2; }
  .field-actions { grid-column: span 6; justify-content: flex-end; }
}

@container catalog-panel (inline-size >= 900px) {
  .filter-dock {
    grid-template-columns:
      minmax(155px, 2.2fr)
      minmax(108px, 1.25fr)
      minmax(112px, 1.25fr)
      minmax(78px, 0.85fr)
      repeat(2, minmax(64px, 0.75fr))
      minmax(80px, 0.9fr)
      auto;
  }
  .field-query,
  .field-cat,
  .field-loc,
  .field-kadar,
  .field-num,
  .field-size,
  .field-actions {
    grid-column: auto;
  }
}

.filter-field {
  display: flex;
  flex-direction: column;
  gap: 0.22rem;
  min-inline-size: 0;
}

.filter-label {
  margin: 0;
  font-size: 0.72rem;
  font-weight: 700;
  color: #334155;
  white-space: nowrap;
}

.filter-input {
  border-color: #738298;
  border-radius: 0.55rem;
  min-block-size: 34px;
}

.catalog-help-btn:focus-visible,
.catalog-sync-btn:focus-visible,
.filter-input:focus-visible,
.clear-btn:focus-visible,
.copy-btn:focus-visible,
.item-title-btn:focus-visible,
.catalog-table-wrapper:focus-visible,
.page-link:focus-visible,
.summary-reset-btn:focus-visible,
.summary-toggle-btn:focus-visible,
.breakdown-active-pill:focus-visible,
.breakdown-tile-btn:focus-visible,
.breakdown-model-btn:focus-visible,
.breakdown-length-chip:focus-visible,
.breakdown-other-btn:focus-visible,
.view-mode-btn:focus-visible {
  outline: 2px solid #3f37c9;
  outline-offset: 2px;
  box-shadow: none;
}

@media (pointer: coarse) {
  .filter-input {
    font-size: max(1rem, 1em);
    min-block-size: 44px;
  }
  .catalog-help-btn,
  .catalog-sync-btn,
  .summary-toggle-btn,
  .breakdown-tile-btn,
  .breakdown-model-btn,
  .breakdown-length-chip,
  .breakdown-other-btn,
  .submit-btn,
  .copy-btn,
  .clear-btn {
    min-block-size: 44px;
    min-inline-size: 44px;
  }
}

.search-box {
  position: relative;
  display: flex;
  align-items: center;
}

.search-icon {
  position: absolute;
  inset-inline-start: 0.6rem;
  font-size: 0.8rem;
  color: #475569;
  pointer-events: none;
}

.has-search-icon {
  padding-inline: 1.85rem 1.9rem;
}

.has-search-icon::-webkit-search-cancel-button {
  -webkit-appearance: none;
  appearance: none;
}

.clear-btn,
.copy-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-inline-size: 26px;
  min-block-size: 26px;
}

.clear-btn {
  position: absolute;
  inset-inline-end: 0.2rem;
  border: 0;
  border-radius: 0.4rem;
  background: transparent;
  color: #475569;
  cursor: pointer;
}

.field-actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.submit-btn {
  min-block-size: 34px;
  border-radius: 0.55rem;
  white-space: nowrap;
  flex: 1 1 auto;
}

@container catalog-panel (inline-size >= 560px) {
  .submit-btn {
    flex: 0 0 auto;
  }
}

/* ─── Desktop Results Summary Bar ────────────────────────────────── */
.results-summary-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.65rem 1rem;
  padding-block: 0.625rem;
  padding-inline: 0.875rem;
  margin-block-end: 0.75rem;
  border: 1px solid var(--summary-border);
  border-radius: 0.75rem;
  corner-shape: squircle;
  background-color: var(--summary-tint-end);
  background-image: linear-gradient(135deg, var(--summary-tint-start) 0%, var(--summary-tint-end) 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.85),
    0 1px 3px rgba(63, 55, 201, 0.06);
}

@supports (background: linear-gradient(in oklab, white, black)) {
  .results-summary-bar {
    background-image: linear-gradient(135deg in oklab, var(--summary-tint-start) 0%, var(--summary-tint-end) 100%);
  }
}

@media (prefers-reduced-motion: no-preference) {
  .results-summary-bar {
    transition: opacity 0.18s ease-out, transform 0.18s ease-out;
  }

  @starting-style {
    .results-summary-bar {
      opacity: 0;
      transform: translateY(-4px);
    }
  }
}

.summary-metrics {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.625rem 0.75rem;
  min-inline-size: 0;
}

.summary-icon-box {
  min-inline-size: 2rem;
  min-block-size: 2rem;
  padding: 0.35rem;
  border-radius: 0.55rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--summary-accent);
  color: #ffffff;
  font-size: 0.9rem;
  line-height: 1;
  flex-shrink: 0;
}

.summary-count-group {
  display: inline-flex;
  align-items: baseline;
  gap: 0.4rem;
}

.summary-lead {
  font-size: 0.8125rem;
  font-weight: 600;
  line-height: 1.2;
  color: #475569;
}

.summary-count-num {
  font-size: 1.25rem;
  font-weight: 800;
  line-height: 1.1;
  color: var(--summary-accent-deep);
}

.summary-unit-pill {
  padding-block: 0.18rem;
  padding-inline: 0.5rem;
  border-radius: 999px;
  background: rgba(63, 55, 201, 0.12);
  color: var(--summary-accent-ink);
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1.2;
}

.summary-divider {
  inline-size: 1px;
  block-size: 1.25rem;
  background: rgba(63, 55, 201, 0.22);
  flex-shrink: 0;
}

.summary-controls {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-inline-start: auto;
  min-inline-size: 0;
}

.summary-dirty-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding-block: 0.2rem;
  padding-inline: 0.6rem;
  min-block-size: 28px;
  border-radius: 999px;
  background: #fffbeb;
  border: 1px solid #d97706;
  color: #78350f;
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1.2;
}

.summary-reset-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  min-block-size: 28px;
  min-inline-size: 24px;
  padding-block: 0.2rem;
  padding-inline: 0.65rem;
  border-radius: 999px;
  border: 1px solid #64748b;
  background: #ffffff;
  color: #334155;
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1.25;
  cursor: pointer;
}

.summary-toggle-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-block-size: 28px;
  min-inline-size: 24px;
  padding-block: 0.2rem;
  padding-inline: 0.7rem;
  border-radius: 999px;
  border: 1px solid var(--summary-border);
  background: #ffffff;
  color: var(--summary-accent-ink);
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1.25;
  cursor: pointer;
}

.summary-toggle-btn.active {
  background: var(--summary-accent);
  border-color: var(--summary-accent);
  color: #ffffff;
}

/* ─── Ringkasan Stok Breakdown Panel ─────────────────────────────── */
.breakdown-panel {
  margin-block-end: 0.85rem;
  padding: 0.9rem 1rem;
  border: 1px solid rgba(63, 55, 201, 0.16);
  border-radius: 0.875rem;
  corner-shape: squircle;
  background-color: #fbfcff;
  background-image: linear-gradient(180deg, #ffffff 0%, #f8faff 100%);
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
}

@supports (background: linear-gradient(in oklab, white, black)) {
  .breakdown-panel {
    background-image: linear-gradient(180deg in oklab, #ffffff 0%, #f8faff 100%);
  }
}

.breakdown-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 0.75rem;
  margin-block-end: 0.75rem;
}

.breakdown-title-group {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.breakdown-icon {
  inline-size: 28px;
  block-size: 28px;
  border-radius: 0.5rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: #eef2ff;
  border: 1px solid rgba(63, 55, 201, 0.18);
  color: var(--summary-accent);
  font-size: 0.85rem;
  flex-shrink: 0;
}

.breakdown-title {
  margin: 0;
  font-size: 0.85rem;
  font-weight: 700;
  line-height: 1.2;
  color: #0f172a;
}

.breakdown-subtitle,
.breakdown-hint {
  font-size: 0.74rem;
  color: #475569;
}

.breakdown-active-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-block-size: 26px;
  padding-block: 0.15rem;
  padding-inline: 0.65rem;
  border-radius: 999px;
  border: 1px solid var(--summary-accent);
  background: #eef2ff;
  color: var(--summary-accent-ink);
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
}

.breakdown-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.55rem 0.7rem;
}

@container catalog-panel (inline-size >= 680px) {
  .breakdown-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.breakdown-grid-span {
  grid-column: 1 / -1;
}

.breakdown-grid.is-five-cols {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

@container catalog-panel (inline-size >= 520px) {
  .breakdown-grid.is-five-cols {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@container catalog-panel (inline-size >= 860px) {
  .breakdown-grid.is-five-cols {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
}

.breakdown-tile {
  width: 100%;
  min-inline-size: 0;
  border-radius: 0.75rem;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
}

.breakdown-tile-btn,
.breakdown-model-btn {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 0.38rem;
  text-align: start;
  cursor: pointer;
}

.breakdown-tile-btn {
  padding: 0.6rem 0.75rem;
}

.breakdown-grid.is-five-cols .breakdown-tile-btn {
  padding: 0.5rem 0.65rem;
}

.breakdown-grid.is-five-cols .breakdown-row-top {
  flex-wrap: wrap;
  gap: 0.25rem 0.4rem;
}

.breakdown-grid.is-five-cols .breakdown-bar-track {
  margin-block-start: auto;
}

.breakdown-model-card {
  padding: 0.6rem 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.breakdown-model-btn {
  padding: 0;
  border: 0;
  background: transparent;
}

.breakdown-tile.active {
  border-color: var(--summary-accent);
  background: #f5f7ff;
  box-shadow:
    0 0 0 1px var(--summary-accent),
    0 4px 12px rgba(63, 55, 201, 0.12);
}

.breakdown-row-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  min-inline-size: 0;
}

.breakdown-row-label {
  min-inline-size: 0;
  font-size: 0.79rem;
  font-weight: 700;
  color: #0f172a;
  overflow-wrap: break-word;
}

.breakdown-row-meta {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  white-space: nowrap;
  flex-shrink: 0;
}

.breakdown-count-pill {
  padding-block: 0.1rem;
  padding-inline: 0.45rem;
  border-radius: 999px;
  background: #eef2ff;
  color: var(--summary-accent-ink);
  font-size: 0.73rem;
  font-weight: 700;
  line-height: 1.25;
}

.breakdown-row-pct {
  font-size: 0.72rem;
  font-weight: 600;
  color: #475569;
}

.breakdown-bar-track {
  display: block;
  inline-size: 100%;
  block-size: 6px;
  border-radius: 999px;
  background: #e2e8f0;
  overflow: hidden;
}

.breakdown-bar-fill {
  display: block;
  inline-size: var(--bar-w, 0%);
  block-size: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #3f37c9 0%, #4361ee 100%);
}

@supports (background: linear-gradient(in oklab, white, black)) {
  .breakdown-bar-fill {
    background: linear-gradient(90deg in oklab, #3f37c9 0%, #4361ee 100%);
  }
}

.breakdown-length-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.breakdown-length-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-block-size: 26px;
  padding-block: 0.14rem;
  padding-inline: 0.55rem;
  border-radius: 999px;
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  color: #1e293b;
  font-size: 0.73rem;
  font-weight: 600;
  line-height: 1.2;
  cursor: pointer;
}

.breakdown-chip-count {
  padding-inline: 0.35rem;
  border-radius: 999px;
  background: #eef2ff;
  color: var(--summary-accent-ink);
  font-weight: 700;
}

.breakdown-length-chip.active {
  border-color: var(--summary-accent);
  background: var(--summary-accent);
  color: #ffffff;
}

.breakdown-length-chip.active .breakdown-chip-count {
  background: rgba(255, 255, 255, 0.22);
  color: #ffffff;
}

.breakdown-other-btn {
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem 0.75rem;
  min-block-size: 36px;
  padding: 0.45rem 0.75rem;
  border-radius: 0.65rem;
  border: 1px dashed rgba(63, 55, 201, 0.36);
  background: rgba(238, 242, 255, 0.55);
  color: #1e293b;
  font-size: 0.76rem;
  font-weight: 600;
  text-align: start;
  cursor: pointer;
}

.breakdown-other-text {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.breakdown-other-action {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  color: var(--summary-accent);
  font-weight: 700;
}

.breakdown-other-btn.active {
  border-style: solid;
  border-color: var(--summary-accent);
  background: #eef2ff;
  color: var(--summary-accent-ink);
}

.breakdown-footnote {
  margin: 0.1rem 0 0;
  font-size: 0.73rem;
  color: #475569;
}

@media (hover: hover) {
  .summary-toggle-btn:hover:not(.active) {
    background: #eef2ff;
  }

  .breakdown-tile:not(.active):hover,
  .breakdown-length-chip:hover:not(.active) {
    border-color: var(--summary-border);
    background: #f8faff;
    box-shadow: 0 4px 12px rgba(63, 55, 201, 0.08);
  }

  .breakdown-other-btn:hover:not(.active) {
    border-color: var(--summary-accent);
    background: #eef2ff;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .breakdown-tile,
  .breakdown-other-btn,
  .breakdown-length-chip {
    transition:
      transform 0.16s ease,
      border-color 0.16s ease,
      background-color 0.16s ease,
      box-shadow 0.16s ease;
  }

  .breakdown-tile:not(.active):hover {
    transform: translateY(-1px);
  }

  .breakdown-bar-fill {
    transition: inline-size 0.2s ease-out;
  }
}

@media (hover: hover) {
  .summary-reset-btn:hover:not(:disabled) {
    border-color: var(--summary-accent);
    color: var(--summary-accent);
    background: #ffffff;
  }

  .view-mode-btn:hover:not(.active) {
    color: #0f172a;
    background: rgba(63, 55, 201, 0.08);
  }
}

@media (forced-colors: active) {
  .catalog-help-btn,
  .catalog-sync-btn,
  .catalog-sync-badge,
  .results-summary-bar,
  .summary-reset-btn,
  .summary-toggle-btn,
  .summary-dirty-pill,
  .breakdown-panel,
  .breakdown-icon,
  .breakdown-tile,
  .breakdown-count-pill,
  .breakdown-length-chip,
  .breakdown-other-btn,
  .breakdown-active-pill,
  .view-mode-switch,
  .catalog-grid-card {
    background: Canvas;
    background-image: none;
    color: CanvasText;
    border-color: CanvasText;
    box-shadow: none;
  }

  .breakdown-bar-track {
    background: Canvas;
    border: 1px solid CanvasText;
  }

  .breakdown-bar-fill {
    background: Highlight;
  }

  .summary-toggle-btn.active,
  .breakdown-tile.active,
  .breakdown-length-chip.active,
  .breakdown-other-btn.active {
    background: Highlight;
    color: HighlightText;
    border-color: Highlight;
  }

  .breakdown-tile.active .breakdown-row-label,
  .breakdown-tile.active .breakdown-row-pct,
  .breakdown-other-btn.active .breakdown-other-action {
    color: HighlightText;
  }

  .catalog-sync-btn:disabled {
    color: GrayText;
    border-color: GrayText;
  }

  .catalog-sync-btn.is-synced .catalog-sync-icon {
    color: inherit;
  }

  .catalog-sync-dot {
    background: ButtonText;
  }

  .summary-icon-box,
  .summary-unit-pill,
  .view-mode-btn.active {
    background: Canvas;
    color: CanvasText;
    border: 1px solid CanvasText;
  }

  .summary-divider {
    background: CanvasText;
  }
}

.view-mode-switch {
  display: inline-flex;
  align-items: center;
  padding: 0.15rem;
  gap: 0.15rem;
  border-radius: 999px;
  border: 1px solid var(--summary-border);
  background: #ffffff;
}

.view-mode-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  min-block-size: 24px;
  padding-block: 0.15rem;
  padding-inline: 0.6rem;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #475569;
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1.2;
  cursor: pointer;
}

.view-mode-btn.active {
  background: var(--summary-accent);
  color: #ffffff;
}

@container catalog-panel (inline-size < 720px) {
  .summary-metrics-divider,
  .view-mode-switch {
    display: none;
  }
}

/* ─── Desktop Image Grid ─────────────────────────────────────────── */
.catalog-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.85rem;
}

@container catalog-panel (inline-size >= 900px) {
  .catalog-grid {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
}

.catalog-grid-card {
  position: relative;
  display: grid;
  grid-template-rows: auto 1fr auto;
  min-inline-size: 0;
  border: 1px solid #e2e8f0;
  border-radius: 0.875rem;
  background: #ffffff;
  overflow: clip;
}

@supports (content-visibility: auto) {
  .catalog-grid-card {
    content-visibility: auto;
    contain-intrinsic-size: auto 280px;
  }
}

@supports not (content-visibility: auto) {
  .catalog-grid-card {
    contain: layout style paint;
  }
}

.catalog-grid-card:has(.grid-card-title-btn:focus-visible) {
  outline: 2px solid #3f37c9;
  outline-offset: -2px;
}

@media (hover: hover) {
  .catalog-grid-card:has(.grid-card-title-btn:hover) {
    border-color: var(--summary-border);
    box-shadow: 0 4px 14px rgba(15, 23, 42, 0.08);
  }
}

.grid-card-media {
  display: block;
  inline-size: 100%;
  block-size: auto;
  aspect-ratio: 1;
  object-fit: cover;
  background: #f8fafc;
  border-bottom: 1px solid #f1f5f9;
}

.grid-card-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  color: #64748b;
  font-size: 0.75rem;
}

.grid-card-placeholder i {
  font-size: 1.5rem;
}

.grid-card-body {
  padding: 0.6rem 0.7rem 0.35rem;
  min-inline-size: 0;
}

.grid-card-title-btn {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  line-clamp: 2;
  overflow: clip;
  padding: 0;
  border: 0;
  background: transparent;
  color: #0f172a;
  font-size: 0.8125rem;
  font-weight: 600;
  line-height: 1.3;
  text-align: start;
  cursor: pointer;
}

.grid-card-title-btn:focus-visible {
  outline: none;
}

.grid-card-title-btn::after {
  content: "";
  position: absolute;
  inset: 0;
}

.grid-card-specs {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin: 0.25rem 0 0;
  font-size: 0.74rem;
  font-weight: 600;
  color: #334155;
  line-height: 1.25;
}

.grid-card-footer {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.35rem 0.7rem 0.55rem;
  border-top: 1px solid #f1f5f9;
  font-size: 0.7rem;
  color: #475569;
  min-inline-size: 0;
}

.grid-card-barcode {
  font-weight: 700;
  color: #0f172a;
  white-space: nowrap;
}

.grid-card-loc {
  margin-inline-start: auto;
  white-space: nowrap;
  overflow: clip;
  text-overflow: ellipsis;
}

.grid-card-copy {
  position: relative;
  z-index: 1;
  flex-shrink: 0;
}

/* ─── Empty States & Table ───────────────────────────────────────── */
.state-box {
  text-align: center;
  padding: 2.5rem 1rem;
  border: 1px dashed #cbd5e1;
  border-radius: 0.875rem;
  background: #f8fafc;
}

.catalog-table-wrapper {
  overflow: auto;
  max-block-size: min(68dvh, 720px);
  border: 1px solid #e2e8f0;
  border-radius: 0.875rem;
  background: #ffffff;
  scrollbar-gutter: stable;
}

.catalog-table {
  --label-lokasi: "Lokasi";
  --label-berat: "Berat";
  --label-kadar: "Kadar";
  --label-size: "Size";
  --label-pabrik: "Pabrik";
}

.catalog-table thead {
  position: sticky;
  inset-block-start: 0;
  z-index: 2;
}

.catalog-table thead th {
  background: #f8fafc;
  color: #475569;
  font-size: 0.74rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  border-bottom: 1px solid #e2e8f0;
  text-wrap: balance;
  white-space: nowrap;
}

.catalog-row {
  cursor: pointer;
}

.catalog-thumb,
.catalog-thumb-placeholder {
  width: 46px;
  height: 46px;
  object-fit: cover;
  background: #f8fafc;
}

.item-title-btn {
  display: block;
  padding: 0;
  border: 0;
  background: transparent;
  color: #0f172a;
  font-size: 0.875rem;
  font-weight: 600;
  text-align: start;
  cursor: pointer;
}

.catalog-row:hover .item-title-btn {
  color: #3f37c9;
}

.tabular {
  font-variant-numeric: tabular-nums;
}

@container catalog-panel (inline-size < 720px) {
  .catalog-table-wrapper {
    border: 0;
    max-block-size: none;
    background: transparent;
    overflow: visible;
  }
  .catalog-table,
  .catalog-table tbody {
    display: block;
    inline-size: 100%;
  }
  .catalog-table thead {
    display: none;
  }
  .catalog-table tbody tr {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.5rem 0.75rem;
    padding: 0.85rem;
    margin-block-end: 0.75rem;
    border: 1px solid #e2e8f0;
    border-radius: 0.875rem;
    background: #ffffff;
  }
  .catalog-table tbody td {
    display: block;
    padding: 0;
    border: 0;
  }
  .catalog-table tbody td.cell-foto {
    grid-column: 1;
    grid-row: 1 / 3;
    text-align: start !important;
  }
  .catalog-table tbody td.cell-barcode {
    grid-column: 2;
    grid-row: 1;
  }
  .catalog-table tbody td.cell-nama {
    grid-column: 2;
    grid-row: 2;
  }
  .catalog-table tbody td.cell-attr {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 0.4rem;
    border-top: 1px solid #f1f5f9;
    text-align: end !important;
  }
  .cell-lokasi::before { content: var(--label-lokasi) ": "; }
  .cell-berat::before { content: var(--label-berat) ": "; }
  .cell-kadar::before { content: var(--label-kadar) ": "; }
  .cell-size::before { content: var(--label-size) ": "; }
  .cell-pabrik::before { content: var(--label-pabrik) ": "; }
  .cell-attr::before {
    font-size: 0.75rem;
    font-weight: 600;
    color: #475569;
    text-align: start;
  }
}
</style>

<style>
.catalog-help-dialog {
  margin: auto;
  padding: 0;
  inline-size: min(520px, calc(100dvw - 1.5rem));
  max-inline-size: 100%;
  max-block-size: calc(100dvh - 1.5rem);
  overflow: auto;
  border: 1px solid rgba(15, 23, 42, 0.12);
  border-radius: 1rem;
  background: #ffffff;
  color: #0f172a;
  box-shadow: 0 24px 48px -12px rgba(15, 23, 42, 0.25);
}

.catalog-help-dialog:modal {
  overscroll-behavior: contain;
}

.catalog-help-dialog::backdrop {
  overflow: hidden;
  overscroll-behavior: contain;
  background-color: rgba(15, 23, 42, 0.45);
}

.catalog-help-dialog .help-dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.9rem 1.15rem;
  border-bottom: 1px solid #e2e8f0;
}

.catalog-help-dialog .help-dialog-heading {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  min-inline-size: 0;
}

.catalog-help-dialog .help-dialog-icon {
  inline-size: 30px;
  block-size: 30px;
  border-radius: 0.55rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: #eef2ff;
  border: 1px solid rgba(63, 55, 201, 0.2);
  color: #3f37c9;
  flex-shrink: 0;
}

.catalog-help-dialog .help-dialog-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  line-height: 1.25;
  color: #0f172a;
}

.catalog-help-dialog .help-close-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-inline-size: 34px;
  min-block-size: 34px;
  border: 0;
  border-radius: 0.5rem;
  background: transparent;
  color: #475569;
  cursor: pointer;
}

@media (pointer: coarse) {
  .catalog-help-dialog .help-close-icon-btn {
    min-inline-size: 44px;
    min-block-size: 44px;
  }
}

.catalog-help-dialog .help-close-icon-btn:focus-visible {
  outline: 2px solid #3f37c9;
  outline-offset: 2px;
}

@media (hover: hover) {
  .catalog-help-dialog .help-close-icon-btn:hover {
    background: #f1f5f9;
    color: #0f172a;
  }
}

.catalog-help-dialog .help-dialog-body {
  padding: 1rem 1.15rem;
  font-size: 0.875rem;
  line-height: 1.5;
  color: #334155;
}

.catalog-help-dialog .help-steps {
  margin: 0;
  padding-inline-start: 1.2rem;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.catalog-help-dialog .help-steps code {
  padding: 0.08rem 0.35rem;
  border-radius: 0.35rem;
  background: #f1f5f9;
  color: #312e81;
  font-size: 0.8125rem;
}

.catalog-help-dialog .help-dialog-footer {
  display: flex;
  justify-content: flex-end;
  padding: 0.75rem 1.15rem;
  border-top: 1px solid #e2e8f0;
  background: #f8fafc;
}

@media (forced-colors: active) {
  .catalog-help-dialog,
  .catalog-help-dialog .help-dialog-icon {
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
  }
}
</style>
