<template>
  <div class="page-content">
    <!-- Header Page -->
    <div class="page-header d-flex align-items-center justify-content-between flex-wrap gap-3 mb-4">
      <div>
        <h1 class="page-title d-flex align-items-center gap-2">
          <i class="bi bi-wrench-adjustable-circle text-gold"></i>
          Informasi Toko
        </h1>
        <nav aria-label="breadcrumb">
          <ol class="breadcrumb mb-0">
            <li class="breadcrumb-item"><router-link to="/dashboard">Home</router-link></li>
            <li class="breadcrumb-item active" aria-current="page">Layanan &amp; Ongkos</li>
          </ol>
        </nav>
      </div>

      <!-- Role & Access Info -->
      <div class="d-flex align-items-center gap-2">
        <button
          v-if="isSupervisor"
          class="btn btn-sm btn-outline-dark shadow-sm d-flex align-items-center gap-2 px-3 py-2 rounded-pill fw-semibold"
          @click="openAccessModal"
          title="Atur siapa saja yang bisa mengedit data layanan dan informasi operasional"
        >
          <i class="bi bi-shield-lock-fill text-gold"></i>
          <span>Kelola Akses Edit</span>
        </button>

        <div class="badge-role-info shadow-sm d-flex align-items-center gap-2 px-3 py-2 rounded-pill d-none d-md-flex">
          <i :class="canEdit ? 'bi-shield-check text-success' : 'bi-info-circle text-primary'"></i>
          <span class="small fw-semibold text-secondary">
            Role: <span class="text-uppercase text-dark font-monospace">{{ auth.userRole || 'staff' }}</span>
          </span>
        </div>
      </div>
    </div>

    <!-- Main Container Card -->
    <div class="card border-0 shadow-sm mb-4 overflow-hidden rounded-4">
      <!-- Tabs Navigation -->
      <div class="card-body p-2 bg-light rounded-top border-bottom overflow-hidden">
        <div class="tabs-scrollable">
          <button
            v-for="tab in tabs"
            :key="tab.id"
            class="btn tab-btn px-4 py-2 fw-bold d-flex align-items-center gap-2 transition-all text-nowrap"
            :class="[
              activeTab === tab.id ? 'active-tab shadow-sm' : 'text-secondary hover-bg',
              { 'd-none': tab.id === 'bisa' || tab.id === 'tidak_bisa' }
            ]"
            @click="activeTab = tab.id"
          >
            <i :class="['bi', tab.icon]"></i>
            {{ tab.label }}
          </button>
        </div>
      </div>

      <!-- Content Area -->
      <div class="card-body p-4 bg-white rounded-bottom">
        <div v-if="loading" class="text-center py-5">
          <div class="spinner-border text-gold text-center d-block mx-auto mb-3" role="status" style="width: 3rem; height: 3rem">
            <span class="visually-hidden">Loading...</span>
          </div>
          <p class="text-muted">Memuat data layanan toko...</p>
        </div>

        <template v-else>
          <transition name="tab-fade" mode="out-in">
            <!-- TAB 1: INFORMASI OPERASIONAL -->
            <div v-if="activeTab === 'ops'" key="ops" class="tab-pane-content">
              <div class="d-flex flex-column flex-md-row justify-content-md-between align-items-md-center mb-4 gap-3">
                <div>
                  <h5 class="fw-extrabold text-dark mb-1 text-nowrap">
                    <i class="bi bi-journal-check text-gold me-2"></i>Alur Kerja Harian & Informasi Operasional
                  </h5>
                  <p class="text-muted small mb-0 text-nowrap">Ketentuan harian yang menjadi acuan staf untuk melakukan pekerjaan setiap hari.</p>
                </div>
                <div class="d-flex align-items-center gap-2 w-100 w-md-auto justify-content-between justify-content-md-end ms-0 ms-md-auto">
                  <!-- Search Input -->
                  <div class="input-group position-relative shadow-sm rounded-pill flex-grow-1 flex-md-grow-0" style="max-width: 220px; height: 36px;">
                    <span class="input-group-text bg-white border-0 text-muted rounded-start-pill py-1"><i class="bi bi-search small"></i></span>
                    <input
                      v-model="searchQueryOps"
                      type="text"
                      class="form-control border-0 ps-1 rounded-end-pill pe-5 search-input-custom bg-white py-1"
                      style="height: 36px; font-size: 0.85rem;"
                      placeholder="Cari Topik..."
                    />
                    <button v-if="searchQueryOps" class="btn btn-link text-muted border-0 p-1 px-2 position-absolute end-0 top-50 translate-middle-y z-3" @click="searchQueryOps = ''">
                      <i class="bi bi-x fs-6"></i>
                    </button>
                  </div>
                  <!-- Atur Urutan Button -->
                  <button
                    v-if="canEdit && data.opsTopics?.length > 1"
                    class="btn btn-outline-secondary btn-sm px-3 d-flex align-items-center justify-content-center gap-2 text-nowrap rounded-3"
                    style="height: 36px;"
                    @click="openReorderOpsModal"
                    title="Atur susunan letak posisi card manual"
                  >
                    <i class="bi bi-arrow-down-up text-gold"></i> Atur Urutan
                  </button>
                  <!-- Tambah Topik Button -->
                  <button
                    v-if="canEdit"
                    class="btn btn-gold btn-sm px-3 d-flex align-items-center justify-content-center gap-2 text-nowrap"
                    style="height: 36px;"
                    @click="openAddTopicModal"
                  >
                    <i class="bi bi-plus-circle"></i> Tambah Topik
                  </button>
                </div>
              </div>

              <!-- Case 1: Belum ada data di database -->
              <div v-if="!data.opsTopics?.length" class="text-center py-5 border rounded-4 bg-light shadow-sm">
                <i class="bi bi-journal-x fs-1 text-gold-subtle d-block mb-3"></i>
                <h6 class="fw-bold text-secondary">Belum ada data topik operasional</h6>
                <p class="text-muted small mb-0">Klik tombol "Tambah Topik" untuk menambahkan alur kerja baru.</p>
              </div>

              <!-- Case 2: Ada data, tapi tidak cocok dengan filter pencarian -->
              <div v-else-if="!filteredOpsTopics.length" class="text-center py-5 border rounded-4 bg-light shadow-sm">
                <i class="bi bi-search fs-1 text-gold-subtle d-block mb-3"></i>
                <h6 class="fw-bold text-secondary">Tidak ada topik yang cocok dengan pencarian "{{ searchQueryOps }}"</h6>
                <p class="text-muted small mb-0">Coba gunakan kata kunci pencarian lainnya.</p>
              </div>

              <!-- Case 3: Topic Cards Masonry Grid (Desktop 2-Kolom, Mobile 1-Kolom Bebas Gap) -->
              <div v-else>
                <!-- Desktop 2-Column Masonry (Screen >= 992px) -->
                <div class="d-none d-lg-flex row g-4 align-items-start">
                  <!-- Kolom Kiri -->
                  <div class="col-6 d-flex flex-column gap-4">
                    <div v-for="topic in colLeftOpsTopics" :key="topic.id" class="w-100">
                      <div class="card border border-light-subtle p-3 p-md-4 shadow-sm rounded-4 interactive-card position-relative bg-white">
                        <!-- Card Header -->
                        <div class="d-flex align-items-center justify-content-between pb-3 mb-3 border-bottom border-light">
                          <div class="d-flex align-items-center gap-2">
                            <div class="sop-icon-circle bg-light rounded-circle d-flex align-items-center justify-content-center shadow-xs flex-shrink-0" style="width: 40px; height: 40px;">
                              <i :class="['bi', topic.icon || 'bi-journal-check', 'fs-5', 'text-' + (topic.color || 'gold')]"></i>
                            </div>
                            <h5 class="fw-extrabold text-dark mb-0" style="font-size: 1rem;" v-html="highlightText(topic.title, searchQueryOps)"></h5>
                          </div>

                          <!-- Dropdown Actions -->
                          <div v-if="canEdit" class="dropdown flex-shrink-0">
                            <button class="btn btn-link text-muted p-1 border-0" type="button" data-bs-toggle="dropdown" aria-expanded="false">
                              <i class="bi bi-three-dots-vertical fs-6"></i>
                            </button>
                            <ul class="dropdown-menu dropdown-menu-end shadow border-0 py-2">
                              <li>
                                <a class="dropdown-item d-flex align-items-center gap-2 py-2" href="#" @click.prevent="openEditTopicModal(topic)">
                                  <i class="bi bi-pencil text-primary"></i> Edit Topik
                                </a>
                              </li>
                              <li>
                                <a class="dropdown-item d-flex align-items-center gap-2 py-2" href="#" @click.prevent="moveTopicInList(topic.id, 'up')">
                                  <i class="bi bi-arrow-up text-secondary"></i> Geser ke Atas
                                </a>
                              </li>
                              <li>
                                <a class="dropdown-item d-flex align-items-center gap-2 py-2" href="#" @click.prevent="moveTopicInList(topic.id, 'down')">
                                  <i class="bi bi-arrow-down text-secondary"></i> Geser ke Bawah
                                </a>
                              </li>
                              <li><hr class="dropdown-divider my-1"></li>
                              <li>
                                <a class="dropdown-item text-danger d-flex align-items-center gap-2 py-2" href="#" @click.prevent="deleteTopicItem(topic)">
                                  <i class="bi bi-trash text-danger"></i> Hapus Topik
                                </a>
                              </li>
                            </ul>
                          </div>
                        </div>

                        <!-- Card Body -->
                        <div class="sop-card-body small text-secondary-emphasis lh-relaxed">
                          <!-- Konten Deskripsi Umum Topik -->
                          <div v-if="topic.content" v-html="renderTopicContent(topic.content, searchQueryOps)" :class="{ 'mb-3 pb-2 border-bottom border-light-subtle': topic.points && topic.points.length }"></div>

                          <!-- Daftar Poin Interaktif Berfoto -->
                          <div v-if="topic.points && topic.points.length" class="d-flex flex-column gap-2 mt-2">
                            <div
                              v-for="(pt, pIdx) in topic.points"
                              :key="pt.id || pIdx"
                              class="point-item-card p-2 rounded-3 bg-light-subtle border border-light transition-all"
                            >
                              <div class="d-flex align-items-start gap-2">
                                <span class="badge bg-gold-gradient rounded-pill mt-1 shadow-xs flex-shrink-0" style="font-size: 0.72rem; min-width: 1.6rem; text-shadow: 0 1px 1px rgba(0,0,0,0.1);">
                                  {{ pt.number || (pIdx + 1) }}
                                </span>
                                <div class="flex-grow-1 min-w-0">
                                  <div class="text-dark-emphasis fw-medium" style="line-height: 1.5;" v-html="highlightText(formatBold(pt.text), searchQueryOps)"></div>
                                  
                                  <!-- Tombol Lihat Contoh Barang jika ada foto -->
                                  <div v-if="pt.images && pt.images.length" class="mt-2 pt-2 border-top border-light-subtle d-flex align-items-center justify-content-between flex-wrap gap-2">
                                    <button
                                      type="button"
                                      class="btn btn-contoh-barang d-inline-flex align-items-center gap-2 px-3 py-2 rounded-pill shadow-xs"
                                      @click="openGallery(topic, pt)"
                                    >
                                      <i class="bi bi-images text-gold"></i>
                                      <span class="small fw-bold text-dark">Lihat Contoh Barang</span>
                                      <span class="badge bg-gold-gradient text-white rounded-pill px-2 py-1 ms-1" style="font-size: 0.7rem;">
                                        {{ pt.images.length }} Foto
                                      </span>
                                    </button>
                                    <span class="text-muted small d-none d-sm-inline" style="font-size: 0.72rem;">
                                      <i class="bi bi-eye text-gold me-1"></i>Klik untuk lihat
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <!-- Kolom Kanan -->
                  <div class="col-6 d-flex flex-column gap-4">
                    <div v-for="topic in colRightOpsTopics" :key="topic.id" class="w-100">
                      <div class="card border border-light-subtle p-3 p-md-4 shadow-sm rounded-4 interactive-card position-relative bg-white">
                        <!-- Card Header -->
                        <div class="d-flex align-items-center justify-content-between pb-3 mb-3 border-bottom border-light">
                          <div class="d-flex align-items-center gap-2">
                            <div class="sop-icon-circle bg-light rounded-circle d-flex align-items-center justify-content-center shadow-xs flex-shrink-0" style="width: 40px; height: 40px;">
                              <i :class="['bi', topic.icon || 'bi-journal-check', 'fs-5', 'text-' + (topic.color || 'gold')]"></i>
                            </div>
                            <h5 class="fw-extrabold text-dark mb-0" style="font-size: 1rem;" v-html="highlightText(topic.title, searchQueryOps)"></h5>
                          </div>

                          <!-- Dropdown Actions -->
                          <div v-if="canEdit" class="dropdown flex-shrink-0">
                            <button class="btn btn-link text-muted p-1 border-0" type="button" data-bs-toggle="dropdown" aria-expanded="false">
                              <i class="bi bi-three-dots-vertical fs-6"></i>
                            </button>
                            <ul class="dropdown-menu dropdown-menu-end shadow border-0 py-2">
                              <li>
                                <a class="dropdown-item d-flex align-items-center gap-2 py-2" href="#" @click.prevent="openEditTopicModal(topic)">
                                  <i class="bi bi-pencil text-primary"></i> Edit Topik
                                </a>
                              </li>
                              <li>
                                <a class="dropdown-item d-flex align-items-center gap-2 py-2" href="#" @click.prevent="moveTopicInList(topic.id, 'up')">
                                  <i class="bi bi-arrow-up text-secondary"></i> Geser ke Atas
                                </a>
                              </li>
                              <li>
                                <a class="dropdown-item d-flex align-items-center gap-2 py-2" href="#" @click.prevent="moveTopicInList(topic.id, 'down')">
                                  <i class="bi bi-arrow-down text-secondary"></i> Geser ke Bawah
                                </a>
                              </li>
                              <li><hr class="dropdown-divider my-1"></li>
                              <li>
                                <a class="dropdown-item text-danger d-flex align-items-center gap-2 py-2" href="#" @click.prevent="deleteTopicItem(topic)">
                                  <i class="bi bi-trash text-danger"></i> Hapus Topik
                                </a>
                              </li>
                            </ul>
                          </div>
                        </div>

                        <!-- Card Body -->
                        <div class="sop-card-body small text-secondary-emphasis lh-relaxed">
                          <!-- Konten Deskripsi Umum Topik -->
                          <div v-if="topic.content" v-html="renderTopicContent(topic.content, searchQueryOps)" :class="{ 'mb-3 pb-2 border-bottom border-light-subtle': topic.points && topic.points.length }"></div>

                          <!-- Daftar Poin Interaktif Berfoto -->
                          <div v-if="topic.points && topic.points.length" class="d-flex flex-column gap-2 mt-2">
                            <div
                              v-for="(pt, pIdx) in topic.points"
                              :key="pt.id || pIdx"
                              class="point-item-card p-2 rounded-3 bg-light-subtle border border-light transition-all"
                            >
                              <div class="d-flex align-items-start gap-2">
                                <span class="badge bg-gold-gradient rounded-pill mt-1 shadow-xs flex-shrink-0" style="font-size: 0.72rem; min-width: 1.6rem; text-shadow: 0 1px 1px rgba(0,0,0,0.1);">
                                  {{ pt.number || (pIdx + 1) }}
                                </span>
                                <div class="flex-grow-1 min-w-0">
                                  <div class="text-dark-emphasis fw-medium" style="line-height: 1.5;" v-html="highlightText(formatBold(pt.text), searchQueryOps)"></div>
                                  
                                  <!-- Tombol Lihat Contoh Barang jika ada foto -->
                                  <div v-if="pt.images && pt.images.length" class="mt-2 p-2 border-top border-light-subtle d-flex align-items-center justify-content-between flex-wrap gap-2">
                                    <button
                                      type="button"
                                      class="btn btn-contoh-barang d-inline-flex align-items-center gap-2 px-3 py-1 rounded-pill shadow-xs"
                                      @click="openGallery(topic, pt)"
                                    >
                                      <i class="bi bi-images text-gold"></i>
                                      <span class="small fw-bold text-dark">Lihat Contoh Barang</span>
                                    </button>
                                    <span class="text-muted small d-none d-sm-inline" style="font-size: 0.72rem;">
                                      <i class="bi bi-eye text-gold me-1"></i>Klik untuk lihat
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Mobile / Tablet 1-Column Stack (Screen < 992px) -->
                <div class="d-flex d-lg-none flex-column gap-3">
                  <div v-for="topic in filteredOpsTopics" :key="topic.id" class="w-100">
                    <div class="card border border-light-subtle p-3 shadow-sm rounded-4 interactive-card position-relative bg-white">
                      <!-- Card Header -->
                      <div class="d-flex align-items-center justify-content-between pb-3 mb-3 border-bottom border-light">
                        <div class="d-flex align-items-center gap-2">
                          <div class="sop-icon-circle bg-light rounded-circle d-flex align-items-center justify-content-center shadow-xs flex-shrink-0" style="width: 38px; height: 38px;">
                            <i :class="['bi', topic.icon || 'bi-journal-check', 'fs-5', 'text-' + (topic.color || 'gold')]"></i>
                          </div>
                          <h5 class="fw-extrabold text-dark mb-0" style="font-size: 0.95rem;" v-html="highlightText(topic.title, searchQueryOps)"></h5>
                        </div>

                        <!-- Dropdown Actions -->
                        <div v-if="canEdit" class="dropdown flex-shrink-0">
                          <button class="btn btn-link text-muted p-1 border-0" type="button" data-bs-toggle="dropdown" aria-expanded="false">
                            <i class="bi bi-three-dots-vertical fs-6"></i>
                          </button>
                          <ul class="dropdown-menu dropdown-menu-end shadow border-0 py-2">
                            <li>
                              <a class="dropdown-item d-flex align-items-center gap-2 py-2" href="#" @click.prevent="openEditTopicModal(topic)">
                                <i class="bi bi-pencil text-primary"></i> Edit Topik
                              </a>
                            </li>
                            <li>
                              <a class="dropdown-item d-flex align-items-center gap-2 py-2" href="#" @click.prevent="moveTopicInList(topic.id, 'up')">
                                <i class="bi bi-arrow-up text-secondary"></i> Geser ke Atas
                              </a>
                            </li>
                            <li>
                              <a class="dropdown-item d-flex align-items-center gap-2 py-2" href="#" @click.prevent="moveTopicInList(topic.id, 'down')">
                                <i class="bi bi-arrow-down text-secondary"></i> Geser ke Bawah
                              </a>
                            </li>
                            <li><hr class="dropdown-divider my-1"></li>
                            <li>
                              <a class="dropdown-item text-danger d-flex align-items-center gap-2 py-2" href="#" @click.prevent="deleteTopicItem(topic)">
                                <i class="bi bi-trash text-danger"></i> Hapus Topik
                              </a>
                            </li>
                          </ul>
                        </div>
                      </div>

                      <!-- Card Body -->
                      <div class="sop-card-body small text-secondary-emphasis lh-relaxed">
                        <!-- Konten Deskripsi Umum Topik -->
                        <div v-if="topic.content" v-html="renderTopicContent(topic.content, searchQueryOps)" :class="{ 'mb-3 pb-2 border-bottom border-light-subtle': topic.points && topic.points.length }"></div>

                        <!-- Daftar Poin Interaktif Berfoto -->
                        <div v-if="topic.points && topic.points.length" class="d-flex flex-column gap-2 mt-2">
                          <div
                            v-for="(pt, pIdx) in topic.points"
                            :key="pt.id || pIdx"
                            class="point-item-card p-2 rounded-3 bg-light-subtle border border-light transition-all"
                          >
                            <div class="d-flex align-items-start gap-2">
                              <span class="badge bg-gold-gradient rounded-pill mt-1 shadow-xs flex-shrink-0" style="font-size: 0.72rem; min-width: 1.6rem; text-shadow: 0 1px 1px rgba(0,0,0,0.1);">
                                {{ pt.number || (pIdx + 1) }}
                              </span>
                              <div class="flex-grow-1 min-w-0">
                                <div class="text-dark-emphasis fw-medium" style="line-height: 1.5;" v-html="highlightText(formatBold(pt.text), searchQueryOps)"></div>
                                
                                <!-- Tombol Lihat Contoh Barang jika ada foto -->
                                <div v-if="pt.images && pt.images.length" class="mt-2 pt-2 border-top border-light-subtle d-flex align-items-center justify-content-between flex-wrap gap-2">
                                  <button
                                    type="button"
                                    class="btn btn-contoh-barang d-inline-flex align-items-center gap-2 px-3 py-2 rounded-pill shadow-xs"
                                    @click="openGallery(topic, pt)"
                                  >
                                    <i class="bi bi-images text-gold"></i>
                                    <span class="small fw-bold text-dark">Lihat Contoh Barang</span>
                                    <span class="badge bg-gold-gradient text-white rounded-pill px-2 py-1 ms-1" style="font-size: 0.7rem;">
                                      {{ pt.images.length }} Foto
                                    </span>
                                  </button>
                                  <span class="text-muted small d-none d-sm-inline" style="font-size: 0.72rem;">
                                    <i class="bi bi-eye text-gold me-1"></i>Klik untuk lihat
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- TAB 2: ONGKOS SERVIS -->
            <div v-else-if="activeTab === 'ongkos'" key="ongkos" class="tab-pane-content">
              <div class="d-flex flex-column flex-md-row justify-content-md-between align-items-md-center mb-4 gap-3">
                <div>
                  <h5 class="fw-extrabold text-dark mb-1 text-nowrap">
                    <i class="bi bi-tag-fill text-gold me-2"></i>Ongkos Servis
                  </h5>
                  <p class="text-muted small mb-0 text-nowrap">Daftar tarif pengerjaan servis barang perhiasan di toko, jika ragu langsung konfirmasi ke tukang.</p>
                </div>
                <div class="d-flex align-items-center gap-2 w-100 w-md-auto justify-content-between justify-content-md-end">
                  <!-- Search Input -->
                  <div class="input-group position-relative shadow-sm rounded-pill flex-grow-1 flex-md-grow-0" style="max-width: 240px; height: 36px;">
                    <span class="input-group-text bg-white border-0 text-muted rounded-start-pill py-1"><i class="bi bi-search small"></i></span>
                    <input
                      v-model="searchQueryOngkos"
                      type="text"
                      class="form-control border-0 ps-1 rounded-end-pill pe-5 search-input-custom bg-white py-1"
                      style="height: 36px; font-size: 0.85rem;"
                      placeholder="Cari Layanan..."
                    />
                    <button v-if="searchQueryOngkos" class="btn btn-link text-muted border-0 p-1 px-2 position-absolute end-0 top-50 translate-middle-y z-3" @click="searchQueryOngkos = ''">
                      <i class="bi bi-x fs-6"></i>
                    </button>
                  </div>
                  <button v-if="canEdit" class="btn btn-gold btn-sm px-3 d-flex align-items-center justify-content-center gap-2 text-nowrap" style="height: 36px;" @click="openAddOngkosModal">
                    <i class="bi bi-plus-circle"></i> Tambah Tarif
                  </button>
                </div>
              </div>

              <!-- Service Cost Cards Grid -->
              <div class="row row-cols-2 row-cols-sm-2 row-cols-md-3 row-cols-lg-5 g-3">
                <div v-for="item in paginatedOngkos" :key="item.id" class="col">
                  <div class="card service-cost-card h-100 border-0 p-3 shadow-sm rounded-4 interactive-card position-relative d-flex flex-column justify-content-between">
                    <!-- Absolute Dropdown Actions -->
                    <div v-if="canEdit" class="position-absolute top-0 end-0 m-2 z-1">
                      <div class="dropdown">
                        <button class="btn btn-link text-muted p-1 border-0" type="button" data-bs-toggle="dropdown" aria-expanded="false">
                          <i class="bi bi-three-dots-vertical fs-6"></i>
                        </button>
                        <ul class="dropdown-menu dropdown-menu-end shadow border-0">
                          <li><a class="dropdown-item" href="#" @click.prevent="openEditOngkosModal(item)"><i class="bi bi-pencil me-2 text-primary"></i> Edit</a></li>
                          <li><hr class="dropdown-divider"></li>
                          <li><a class="dropdown-item text-danger" href="#" @click.prevent="deleteOngkosItem(item.id)"><i class="bi bi-trash me-2"></i> Hapus</a></li>
                        </ul>
                      </div>
                    </div>
                    <!-- Card Body -->
                    <div class="d-flex flex-column justify-content-between h-100 mt-2">
                      <div class="mb-3">
                        <h6 class="service-name fw-extrabold text-dark text-wrap mb-0" style="line-height: 1.4;">{{ item.name }}</h6>
                      </div>
                      <div class="pt-2 border-top border-light-subtle d-flex align-items-center justify-content-between">
                        <div>
                          <span class="text-muted d-block" style="font-size: 0.7rem;">Ongkos</span>
                          <span class="service-cost fw-extrabold text-gold">{{ item.cost == 0 ? 'Free' : 'Rp ' + formatNumber(item.cost) }}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Pagination Ongkos -->
              <div v-if="totalPagesOngkos > 1" class="d-flex justify-content-center mt-4">
                <nav aria-label="Page navigation">
                  <ul class="pagination pagination-sm mb-0">
                    <li class="page-item" :class="{ disabled: currentPageOngkos === 1 }">
                      <a class="page-link" href="#" @click.prevent="currentPageOngkos--">
                        <i class="bi bi-chevron-left"></i>
                      </a>
                    </li>
                    <li
                      v-for="page in totalPagesOngkos"
                      :key="page"
                      class="page-item"
                      :class="{ active: currentPageOngkos === page }"
                    >
                      <a class="page-link" href="#" @click.prevent="currentPageOngkos = page">{{ page }}</a>
                    </li>
                    <li class="page-item" :class="{ disabled: currentPageOngkos === totalPagesOngkos }">
                      <a class="page-link" href="#" @click.prevent="currentPageOngkos++">
                        <i class="bi bi-chevron-right"></i>
                      </a>
                    </li>
                  </ul>
                </nav>
              </div>
            </div>

            <!-- TAB 2: BARANG BISA DISERVIS -->
            <div v-else-if="activeTab === 'bisa'" key="bisa" class="tab-pane-content">
              <div class="d-flex flex-column flex-md-row justify-content-md-between align-items-md-center mb-4 gap-3"> 
                <div>
                  <h5 class="fw-extrabold text-dark mb-1 text-nowrap">
                    <i class="bi bi-check-circle-fill text-success me-2"></i>Barang Bisa Diservis
                  </h5>
                  <p class="text-muted small mb-0 text-nowrap">Contoh jenis kerusakan barang perhiasan yang dapat diterima beserta perkiraan biayanya.</p>
                </div>
                <div class="d-flex flex-column flex-md-row align-items-stretch align-items-md-center gap-2 w-100 w-md-auto justify-content-md-end">
                  <div class="d-flex gap-2 flex-grow-1 flex-md-grow-0">
                    <!-- Search Input -->
                    <div class="input-group position-relative shadow-sm rounded-pill flex-grow-1" style="max-width: 240px; height: 38px;">
                      <span class="input-group-text bg-white border-0 text-muted rounded-start-pill"><i class="bi bi-search"></i></span>
                      <input
                        v-model="searchQueryBisa"
                        type="text"
                        class="form-control border-0 ps-1 rounded-end-pill pe-5 search-input-custom bg-white"
                        style="height: 38px; font-size: 0.9rem;"
                        placeholder="Cari barang..."
                      />
                      <button v-if="searchQueryBisa" class="btn btn-link text-muted border-0 p-1 px-2 position-absolute end-0 top-50 translate-middle-y z-3" @click="searchQueryBisa = ''">
                        <i class="bi bi-x fs-5"></i>
                      </button>
                    </div>

                    <!-- Filter Dropdown -->
                    <div class="dropdown-bisa-container position-relative flex-grow-1" style="max-width: 160px;">
                      <button type="button" class="form-select soft-select shadow-sm d-flex align-items-center justify-content-between ps-3 gap-2 w-100" style="height: 38px; text-align: left;" @click.stop="isOpenBisa = !isOpenBisa">
                        <span class="text-capitalize text-truncate d-inline-block" style="max-width: 80px;">{{ getJenisLabel(filterJenisBisa) || 'Semua Jenis' }}</span>
                      </button>
                      <transition name="dropdown-fade">
                        <ul v-if="isOpenBisa" class="custom-dropdown-menu shadow border-0 py-2 position-absolute start-0 mt-2 z-3 rounded-3 list-unstyled m-0">
                          <li class="px-3 py-2 dropdown-item-custom" :class="{ active: filterJenisBisa === '' }" @click="selectJenisBisa('')">Semua Jenis</li>
                          <li v-for="opt in jenisOptions" :key="opt.value" class="px-3 py-2 dropdown-item-custom" :class="{ active: filterJenisBisa === opt.value }" @click="selectJenisBisa(opt.value)">
                            {{ opt.label }}
                          </li>
                        </ul>
                      </transition>
                    </div>
                  </div>
                  <button v-if="canEdit" class="btn btn-gold btn-add-responsive px-3 d-flex align-items-center gap-2" style="height: 38px" @click="openAddBisaModal">
                    <i class="bi bi-plus-circle"></i> Tambah Informasi
                  </button>
                </div>
              </div>

              <!-- Case 1: Belum ada data di database -->
              <div v-if="!data.barangBisaServis?.length" class="text-center py-5 border rounded-4 bg-light shadow-sm">
                <i class="bi bi-info-circle fs-1 text-gold-subtle d-block mb-3"></i>
                <h6 class="fw-bold text-secondary">Belum ada data informasi barang bisa servis</h6>
                <p class="text-muted small mb-0">Klik tombol "Tambah Informasi" untuk menambahkan data baru.</p>
              </div>

              <!-- Case 2: Ada data, tapi tidak cocok dengan filter pencarian -->
              <div v-else-if="!filteredBisa.length" class="text-center py-5 border rounded-4 bg-light shadow-sm">
                <i class="bi bi-search fs-1 text-gold-subtle d-block mb-3"></i>
                <h6 class="fw-bold text-secondary">Tidak ada data barang untuk jenis "{{ getJenisLabel(filterJenisBisa) }}"</h6>
                <p class="text-muted small mb-0">Coba pilih filter jenis lainnya.</p>
              </div>

              <!-- Case 3: Grid Loop -->
              <template v-else>
                <!-- Desktop view (hidden on mobile) -->
                <div class="d-none d-sm-flex row row-cols-sm-2 row-cols-md-3 row-cols-lg-4 g-4">
                  <div v-for="item in paginatedBisa" :key="item.id" class="col">
                    <div class="card repair-card h-100 border-0 shadow-sm rounded-4 overflow-hidden interactive-card d-flex flex-column">
                      <div class="position-relative repair-image-wrapper bg-light d-flex align-items-center justify-content-center" :style="item.imageUrl ? 'cursor: pointer;' : ''" @click="item.imageUrl && showLargeImage(item.imageUrl)">
                        <img v-if="item.imageUrl" :src="item.imageUrl" :alt="item.name" class="img-fluid repair-image w-100 h-100 object-fit-cover" />
                        <div v-else class="text-center text-muted p-5">
                          <i class="bi bi-image fs-1 text-gold-subtle d-block mb-2"></i>
                          <span class="small text-secondary">Belum ada foto</span>
                        </div>
                        <span class="badge bg-success position-absolute top-3 start-3 px-3 py-2 rounded-pill shadow-sm"><i class="bi bi-check2"></i> Bisa Diservis</span>
                        <span v-if="item.jenis" class="badge bg-dark-glass position-absolute bottom-0 start-0 m-2 px-2 py-1 rounded text-capitalize image-overlay-badge">Jenis: {{ item.jenis }}</span>
                      </div>
                      <div class="card-body p-4 d-flex flex-column justify-content-between flex-grow-1">
                        <div>
                          <h6 class="fw-extrabold text-dark mb-2">{{ item.name }}</h6>
                          <p class="text-secondary small mb-3" style="white-space: pre-line;">{{ item.description || 'Tidak ada deskripsi tambahan.' }}</p>
                        </div>
                        <div class="pt-3 border-top border-light d-flex justify-content-between align-items-center">
                          <div>
                            <span class="text-muted small d-block">Ongkos Servis</span>
                            <span class="fw-bold text-gold">{{ item.cost || '-' }}</span>
                          </div>
                          <div v-if="canEdit" class="d-flex gap-2">
                            <button class="btn btn-sm btn-outline-primary rounded-circle p-2 d-flex align-items-center justify-content-center" style="width: 32px; height: 32px" @click="openEditBisaModal(item)" title="Edit">
                              <i class="bi bi-pencil-fill small"></i>
                            </button>
                            <button class="btn btn-sm btn-outline-danger rounded-circle p-2 d-flex align-items-center justify-content-center" style="width: 32px; height: 32px" @click="deleteBisaItem(item)" title="Hapus">
                              <i class="bi bi-trash-fill small"></i>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Mobile view (hidden on desktop) -->
                <div class="d-flex d-sm-none flex-column gap-3">
                  <div v-for="item in paginatedBisa" :key="item.id" class="card repair-card-mobile border-0 shadow-sm rounded-4 overflow-hidden p-3 position-relative">
                    <div class="d-flex gap-3">
                      <div class="repair-image-wrapper-mobile bg-light rounded-3 overflow-hidden flex-shrink-0" :style="{ width: '85px', height: '85px', cursor: item.imageUrl ? 'pointer' : 'default' }" @click="item.imageUrl && showLargeImage(item.imageUrl)">
                        <img v-if="item.imageUrl" :src="item.imageUrl" :alt="item.name" class="w-100 h-100 object-fit-cover" />
                        <div v-else class="w-100 h-100 d-flex align-items-center justify-content-center text-muted">
                          <i class="bi bi-image fs-4 text-gold-subtle"></i>
                        </div>
                      </div>
                      <div class="flex-grow-1 d-flex flex-column justify-content-between min-w-0">
                        <div class="w-100 min-w-0">
                          <div class="d-flex justify-content-between align-items-start gap-1">
                            <h6 class="fw-extrabold text-dark mb-1 text-wrap flex-grow-1 min-w-0" style="font-size: 0.95rem;">{{ item.name }}</h6>
                            <div v-if="canEdit" class="d-flex gap-1 flex-shrink-0 ms-auto">
                              <button class="btn btn-link text-primary p-0 border-0" @click="openEditBisaModal(item)" title="Edit">
                                <i class="bi bi-pencil-square fs-6"></i>
                              </button>
                              <button class="btn btn-link text-danger p-0 border-0 ms-2" @click="deleteBisaItem(item)" title="Hapus">
                                <i class="bi bi-trash fs-6"></i>
                              </button>
                            </div>
                          </div>
                          <p class="text-secondary small mb-2 text-truncate-2" style="font-size: 0.78rem; line-height: 1.3; white-space: pre-line;">{{ item.description || 'Tidak ada deskripsi tambahan.' }}</p>
                        </div>
                        <div class="d-flex justify-content-between align-items-end pt-1 border-top border-light-subtle">
                          <div>
                            <span class="text-muted d-block" style="font-size: 0.7rem;">Estimasi Ongkos</span>
                            <span class="fw-bold text-gold small">{{ item.cost || '-' }}</span>
                          </div>
                          <span v-if="item.jenis" class="badge bg-gold-light text-gold text-capitalize px-2 py-1 rounded" style="font-size: 0.7rem;">{{ item.jenis }}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Pagination Bisa -->
                <div v-if="totalPagesBisa > 1" class="d-flex justify-content-center mt-4">
                  <nav aria-label="Page navigation">
                    <ul class="pagination pagination-sm mb-0">
                      <li class="page-item" :class="{ disabled: currentPageBisa === 1 }">
                        <a class="page-link" href="#" @click.prevent="currentPageBisa--">
                          <i class="bi bi-chevron-left"></i>
                        </a>
                      </li>
                      <li
                        v-for="page in totalPagesBisa"
                        :key="page"
                        class="page-item"
                        :class="{ active: currentPageBisa === page }"
                      >
                        <a class="page-link" href="#" @click.prevent="currentPageBisa = page">{{ page }}</a>
                      </li>
                      <li class="page-item" :class="{ disabled: currentPageBisa === totalPagesBisa }">
                        <a class="page-link" href="#" @click.prevent="currentPageBisa++">
                          <i class="bi bi-chevron-right"></i>
                        </a>
                      </li>
                    </ul>
                  </nav>
                </div>
              </template>
            </div>

            <!-- TAB 3: BARANG TIDAK BISA DISERVIS -->
            <div v-else-if="activeTab === 'tidak_bisa'" key="tidak_bisa" class="tab-pane-content">
              <div class="d-flex flex-column flex-md-row justify-content-md-between align-items-md-center mb-4 gap-3">
                <div>
                  <h5 class="fw-extrabold text-dark mb-1 text-nowrap">
                    <i class="bi bi-x-circle-fill text-danger me-2"></i>Barang Tidak Bisa Diservis
                  </h5>
                  <p class="text-muted small mb-0 text-nowrap">Daftar material atau jenis perhiasan yang tidak bisa diterima untuk servis demi menghindari kerusakan permanen.</p>
                </div>
                <div class="d-flex flex-column flex-md-row align-items-stretch align-items-md-center gap-2 w-100 w-md-auto justify-content-md-end">
                  <div class="d-flex gap-2 flex-grow-1 flex-md-grow-0">
                    <!-- Search Input -->
                    <div class="input-group position-relative shadow-sm rounded-pill flex-grow-1" style="max-width: 240px; height: 38px;">
                      <span class="input-group-text bg-white border-0 text-muted rounded-start-pill"><i class="bi bi-search"></i></span>
                      <input
                        v-model="searchQueryTidakBisa"
                        type="text"
                        class="form-control border-0 ps-1 rounded-end-pill pe-5 search-input-custom bg-white"
                        style="height: 38px; font-size: 0.9rem;"
                        placeholder="Cari barang..."
                      />
                      <button v-if="searchQueryTidakBisa" class="btn btn-link text-muted border-0 p-1 px-2 position-absolute end-0 top-50 translate-middle-y z-3" @click="searchQueryTidakBisa = ''">
                        <i class="bi bi-x fs-5"></i>
                      </button>
                    </div>

                    <!-- Filter Dropdown -->
                    <div class="dropdown-tidakbisa-container position-relative flex-grow-1" style="max-width: 160px;">
                      <button type="button" class="form-select soft-select shadow-sm d-flex align-items-center justify-content-between ps-3 gap-2 w-100" style="height: 38px; text-align: left;" @click.stop="isOpenTidakBisa = !isOpenTidakBisa">
                        <span class="text-capitalize text-truncate d-inline-block" style="max-width: 80px;">{{ getJenisLabel(filterJenisTidakBisa) || 'Semua Jenis' }}</span>
                      </button>
                      <transition name="dropdown-fade">
                        <ul v-if="isOpenTidakBisa" class="custom-dropdown-menu shadow border-0 py-2 position-absolute start-0 mt-2 z-3 rounded-3 list-unstyled m-0">
                          <li class="px-3 py-2 dropdown-item-custom" :class="{ active: filterJenisTidakBisa === '' }" @click="selectJenisTidakBisa('')">Semua Jenis</li>
                          <li v-for="opt in jenisOptions" :key="opt.value" class="px-3 py-2 dropdown-item-custom" :class="{ active: filterJenisTidakBisa === opt.value }" @click="selectJenisTidakBisa(opt.value)">
                            {{ opt.label }}
                          </li>
                        </ul>
                      </transition>
                    </div>
                  </div>
                  <button v-if="canEdit" class="btn btn-gold btn-add-responsive px-3 d-flex align-items-center gap-2" style="height: 38px" @click="openAddTidakBisaModal">
                    <i class="bi bi-plus-circle"></i> Tambah Informasi
                  </button>
                </div>
              </div>

              <!-- Case 1: Belum ada data di database -->
              <div v-if="!data.barangTidakBisaServis?.length" class="text-center py-5 border rounded-4 bg-light shadow-sm">
                <i class="bi bi-info-circle fs-1 text-gold-subtle d-block mb-3"></i>
                <h6 class="fw-bold text-secondary">Belum ada data informasi barang tidak bisa servis</h6>
                <p class="text-muted small mb-0">Klik tombol "Tambah Informasi" untuk menambahkan data baru.</p>
              </div>

              <!-- Case 2: Ada data, tapi tidak cocok dengan filter pencarian -->
              <div v-else-if="!filteredTidakBisa.length" class="text-center py-5 border rounded-4 bg-light shadow-sm">
                <i class="bi bi-search fs-1 text-gold-subtle d-block mb-3"></i>
                <h6 class="fw-bold text-secondary">Tidak ada data barang untuk jenis "{{ getJenisLabel(filterJenisTidakBisa) }}"</h6>
                <p class="text-muted small mb-0">Coba pilih filter jenis lainnya.</p>
              </div>

              <!-- Case 3: Grid Loop -->
              <template v-else>
                <!-- Desktop view (hidden on mobile) -->
                <div class="d-none d-sm-flex row row-cols-sm-2 row-cols-md-3 row-cols-lg-4 g-4">
                  <div v-for="item in paginatedTidakBisa" :key="item.id" class="col">
                    <div class="card repair-card h-100 border-0 shadow-sm rounded-4 overflow-hidden interactive-card d-flex flex-column">
                      <div class="position-relative repair-image-wrapper bg-light d-flex align-items-center justify-content-center" :style="item.imageUrl ? 'cursor: pointer;' : ''" @click="item.imageUrl && showLargeImage(item.imageUrl)">
                        <img v-if="item.imageUrl" :src="item.imageUrl" :alt="item.name" class="img-fluid repair-image w-100 h-100 object-fit-cover" />
                        <div v-else class="text-center text-muted p-5">
                          <i class="bi bi-image fs-1 text-gold-subtle d-block mb-2"></i>
                          <span class="small text-secondary">Belum ada foto</span>
                        </div>
                        <span v-if="item.kadar" class="badge bg-dark-glass position-absolute bottom-0 start-0 m-2 px-2 py-1 rounded image-overlay-badge"> {{ item.kadar }}</span>
                        <span v-if="item.jenis" class="badge bg-dark-glass position-absolute bottom-0 end-0 m-2 px-2 py-1 rounded text-capitalize image-overlay-badge"> {{ item.jenis }}</span>
                      </div>
                      <div class="card-body p-4 d-flex flex-column justify-content-between flex-grow-1">
                        <div>
                          <h6 class="fw-extrabold text-dark mb-2">{{ item.name }}</h6>
                          <p class="text-secondary small mb-3" style="white-space: pre-line;">{{ item.reason || 'Tidak ada keterangan tambahan.' }}</p>
                        </div>
                        <div v-if="canEdit" class="pt-3 border-top border-light d-flex justify-content-end align-items-center gap-2">
                          <button class="btn btn-sm btn-outline-primary rounded-circle p-2 d-flex align-items-center justify-content-center" style="width: 32px; height: 32px" @click="openEditTidakBisaModal(item)" title="Edit">
                            <i class="bi bi-pencil-fill small"></i>
                          </button>
                          <button class="btn btn-sm btn-outline-danger rounded-circle p-2 d-flex align-items-center justify-content-center" style="width: 32px; height: 32px" @click="deleteTidakBisaItem(item)" title="Hapus">
                            <i class="bi bi-trash-fill small"></i>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Mobile view (hidden on desktop) -->
                <div class="d-flex d-sm-none flex-column gap-3">
                  <div v-for="item in paginatedTidakBisa" :key="item.id" class="card repair-card-mobile border-0 shadow-sm rounded-4 overflow-hidden p-3 position-relative">
                    <div class="d-flex gap-3">
                      <div class="repair-image-wrapper-mobile bg-light rounded-3 overflow-hidden flex-shrink-0" :style="{ width: '85px', height: '85px', cursor: item.imageUrl ? 'pointer' : 'default' }" @click="item.imageUrl && showLargeImage(item.imageUrl)">
                        <img v-if="item.imageUrl" :src="item.imageUrl" :alt="item.name" class="w-100 h-100 object-fit-cover" />
                        <div v-else class="w-100 h-100 d-flex align-items-center justify-content-center text-muted">
                          <i class="bi bi-image fs-4 text-gold-subtle"></i>
                        </div>
                      </div>
                      <div class="flex-grow-1 d-flex flex-column justify-content-between min-w-0">
                        <div class="w-100 min-w-0">
                          <div class="d-flex justify-content-between align-items-start gap-1">
                            <h6 class="fw-extrabold text-dark mb-1 text-wrap flex-grow-1 min-w-0" style="font-size: 0.95rem;">{{ item.name }}</h6>
                            <div v-if="canEdit" class="d-flex gap-1 flex-shrink-0 ms-auto">
                              <button class="btn btn-link text-primary p-0 border-0" @click="openEditTidakBisaModal(item)" title="Edit">
                                <i class="bi bi-pencil-square fs-6"></i>
                              </button>
                              <button class="btn btn-link text-danger p-0 border-0 ms-2" @click="deleteTidakBisaItem(item)" title="Hapus">
                                <i class="bi bi-trash fs-6"></i>
                              </button>
                            </div>
                          </div>
                          <p class="text-secondary small mb-2 text-truncate-2" style="font-size: 0.78rem; line-height: 1.3; white-space: pre-line;">{{ item.reason || 'Tidak ada keterangan tambahan.' }}</p>
                        </div>
                        <div class="d-flex justify-content-between align-items-end pt-1 border-top border-light-subtle">
                          <div>
                            <span class="fw-bold text-danger small">{{ item.kadar || '-' }}</span>
                          </div>
                          <span v-if="item.jenis" class="badge bg-secondary-glass text-secondary text-capitalize px-2 py-1 rounded" style="font-size: 0.7rem;">{{ item.jenis }}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Pagination Tidak Bisa -->
                <div v-if="totalPagesTidakBisa > 1" class="d-flex justify-content-center mt-4">
                  <nav aria-label="Page navigation">
                    <ul class="pagination pagination-sm mb-0">
                      <li class="page-item" :class="{ disabled: currentPageTidakBisa === 1 }">
                        <a class="page-link" href="#" @click.prevent="currentPageTidakBisa--">
                          <i class="bi bi-chevron-left"></i>
                        </a>
                      </li>
                      <li
                        v-for="page in totalPagesTidakBisa"
                        :key="page"
                        class="page-item"
                        :class="{ active: currentPageTidakBisa === page }"
                      >
                        <a class="page-link" href="#" @click.prevent="currentPageTidakBisa = page">{{ page }}</a>
                      </li>
                      <li class="page-item" :class="{ disabled: currentPageTidakBisa === totalPagesTidakBisa }">
                        <a class="page-link" href="#" @click.prevent="currentPageTidakBisa++">
                          <i class="bi bi-chevron-right"></i>
                        </a>
                      </li>
                    </ul>
                  </nav>
                </div>
              </template>
            </div>

            <!-- TAB 5: ONGKOS CUSTOM -->
            <div v-else-if="activeTab === 'custom'" key="custom" class="tab-pane-content">
              <div class="d-flex flex-column flex-md-row justify-content-md-between align-items-md-center mb-4 gap-3">
                <div>
                  <h5 class="fw-extrabold text-dark mb-1 text-nowrap">
                    <i class="bi bi-hammer text-gold me-2"></i>Ongkos Custom
                  </h5>
                  <p class="text-muted small mb-0 text-nowrap">Contoh estimasi biaya pembuatan / custom perhiasan berdasarkan model dan tingkat kerumitan.</p>
                </div>
                <div class="d-flex flex-column flex-md-row align-items-stretch align-items-md-center gap-2 w-100 w-md-auto justify-content-md-end">
                  <div class="d-flex gap-2 flex-grow-1 flex-md-grow-0">
                    <!-- Search Input -->
                    <div class="input-group position-relative shadow-sm rounded-pill flex-grow-1" style="max-width: 240px; height: 38px;">
                      <span class="input-group-text bg-white border-0 text-muted rounded-start-pill"><i class="bi bi-search"></i></span>
                      <input
                        v-model="searchQueryCustom"
                        type="text"
                        class="form-control border-0 ps-1 rounded-end-pill pe-5 search-input-custom bg-white"
                        style="height: 38px; font-size: 0.9rem;"
                        placeholder="Cari barang..."
                      />
                      <button v-if="searchQueryCustom" class="btn btn-link text-muted border-0 p-1 px-2 position-absolute end-0 top-50 translate-middle-y z-3" @click="searchQueryCustom = ''">
                        <i class="bi bi-x fs-5"></i>
                      </button>
                    </div>

                    <!-- Filter Dropdown -->
                    <div class="dropdown-custom-container position-relative flex-grow-1" style="max-width: 160px;">
                      <button type="button" class="form-select soft-select shadow-sm d-flex align-items-center justify-content-between ps-3 gap-2 w-100" style="height: 38px; text-align: left;" @click.stop="isOpenCustom = !isOpenCustom">
                        <span class="text-truncate d-inline-block" style="max-width: 80px;">{{ getJenisLabel(filterJenisCustom) || 'Semua Jenis' }}</span>
                      </button>
                      <transition name="dropdown-fade">
                        <ul v-if="isOpenCustom" class="custom-dropdown-menu shadow border-0 py-2 position-absolute start-0 mt-2 z-3 rounded-3 list-unstyled m-0">
                          <li class="px-3 py-2 dropdown-item-custom" :class="{ active: filterJenisCustom === '' }" @click="selectJenisCustom('')">Semua Jenis</li>
                          <li v-for="opt in jenisOptions" :key="opt.value" class="px-3 py-2 dropdown-item-custom" :class="{ active: filterJenisCustom === opt.value }" @click="selectJenisCustom(opt.value)">
                            {{ opt.label }}
                          </li>
                        </ul>
                      </transition>
                    </div>
                  </div>
                  <button v-if="canEdit" class="btn btn-gold btn-add-responsive px-3 d-flex align-items-center gap-2" style="height: 38px" @click="openAddCustomModal">
                    <i class="bi bi-plus-circle"></i> Tambah Informasi
                  </button>
                </div>
              </div>

              <!-- Case 1: Belum ada data di database -->
              <div v-if="!data.barangCustomServis?.length" class="text-center py-5 border rounded-4 bg-light shadow-sm">
                <i class="bi bi-info-circle fs-1 text-gold-subtle d-block mb-3"></i>
                <h6 class="fw-bold text-secondary">Belum ada data informasi barang custom</h6>
                <p class="text-muted small mb-0">Klik tombol "Tambah Informasi" untuk menambahkan data baru.</p>
              </div>

              <!-- Case 2: Ada data, tapi tidak cocok dengan filter pencarian -->
              <div v-else-if="!filteredCustom.length" class="text-center py-5 border rounded-4 bg-light shadow-sm">
                <i class="bi bi-search fs-1 text-gold-subtle d-block mb-3"></i>
                <h6 class="fw-bold text-secondary">Tidak ada data barang untuk jenis "{{ getJenisLabel(filterJenisCustom) }}"</h6>
                <p class="text-muted small mb-0">Coba pilih filter jenis lainnya.</p>
              </div>

              <!-- Case 3: Grid Loop -->
              <template v-else>
                <!-- Desktop view (hidden on mobile) -->
                <div class="d-none d-sm-flex row row-cols-sm-2 row-cols-md-3 row-cols-lg-4 g-4">
                  <div v-for="item in paginatedCustom" :key="item.id" class="col">
                    <div class="card repair-card h-100 border-0 shadow-sm rounded-4 overflow-hidden interactive-card d-flex flex-column">
                      <div class="position-relative repair-image-wrapper bg-light d-flex align-items-center justify-content-center" :style="item.imageUrl ? 'cursor: pointer;' : ''" @click="item.imageUrl && showLargeImage(item.imageUrl)">
                        <img v-if="item.imageUrl" :src="item.imageUrl" :alt="item.name" class="img-fluid repair-image w-100 h-100 object-fit-cover" />
                        <div v-else class="text-center text-muted p-5">
                          <i class="bi bi-image fs-1 text-gold-subtle d-block mb-2"></i>
                          <span class="small text-secondary">Belum ada foto</span>
                        </div>
                        <span class="badge bg-success position-absolute top-3 start-3 px-3 py-2 rounded-pill shadow-sm"><i class="bi bi-check2"></i> Custom Servis</span>
                        <span v-if="item.jenis" class="badge bg-dark-glass position-absolute bottom-0 start-0 m-2 px-2 py-1 rounded text-capitalize image-overlay-badge">Jenis: {{ item.jenis }}</span>
                      </div>
                      <div class="card-body p-4 d-flex flex-column justify-content-between flex-grow-1">
                        <div>
                          <h6 class="fw-extrabold text-dark mb-2">{{ item.name }}</h6>
                          <p class="text-secondary small mb-3" style="white-space: pre-line;">{{ item.description || 'Tidak ada deskripsi tambahan.' }}</p>
                        </div>
                        <div class="pt-3 border-top border-light d-flex justify-content-between align-items-center">
                          <div>
                            <span class="text-muted small d-block">Ongkos Custom</span>
                            <span class="fw-bold text-gold">{{ item.cost || '-' }}</span>
                          </div>
                          <div v-if="canEdit" class="d-flex gap-2">
                            <button class="btn btn-sm btn-outline-primary rounded-circle p-2 d-flex align-items-center justify-content-center" style="width: 32px; height: 32px" @click="openEditCustomModal(item)" title="Edit">
                              <i class="bi bi-pencil-fill small"></i>
                            </button>
                            <button class="btn btn-sm btn-outline-danger rounded-circle p-2 d-flex align-items-center justify-content-center" style="width: 32px; height: 32px" @click="deleteCustomItem(item)" title="Hapus">
                              <i class="bi bi-trash-fill small"></i>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Mobile view (hidden on desktop) -->
                <div class="d-flex d-sm-none flex-column gap-3">
                  <div v-for="item in paginatedCustom" :key="item.id" class="card repair-card-mobile border-0 shadow-sm rounded-4 overflow-hidden p-3 position-relative">
                    <div class="d-flex gap-3">
                      <div class="repair-image-wrapper-mobile bg-light rounded-3 overflow-hidden flex-shrink-0" :style="{ width: '85px', height: '85px', cursor: item.imageUrl ? 'pointer' : 'default' }" @click="item.imageUrl && showLargeImage(item.imageUrl)">
                        <img v-if="item.imageUrl" :src="item.imageUrl" :alt="item.name" class="w-100 h-100 object-fit-cover" />
                        <div v-else class="w-100 h-100 d-flex align-items-center justify-content-center text-muted">
                          <i class="bi bi-image fs-4 text-gold-subtle"></i>
                        </div>
                      </div>
                      <div class="flex-grow-1 d-flex flex-column justify-content-between min-w-0">
                        <div class="w-100 min-w-0">
                          <div class="d-flex justify-content-between align-items-start gap-1">
                            <h6 class="fw-extrabold text-dark mb-1 text-wrap flex-grow-1 min-w-0" style="font-size: 0.95rem;">{{ item.name }}</h6>
                            <div v-if="canEdit" class="d-flex gap-1 flex-shrink-0 ms-auto">
                              <button class="btn btn-link text-primary p-0 border-0" @click="openEditCustomModal(item)" title="Edit">
                                <i class="bi bi-pencil-square fs-6"></i>
                              </button>
                              <button class="btn btn-link text-danger p-0 border-0 ms-2" @click="deleteCustomItem(item)" title="Hapus">
                                <i class="bi bi-trash fs-6"></i>
                              </button>
                            </div>
                          </div>
                          <p class="text-secondary small mb-2 text-truncate-2" style="font-size: 0.78rem; line-height: 1.3; white-space: pre-line;">{{ item.description || 'Tidak ada deskripsi tambahan.' }}</p>
                        </div>
                        <div class="d-flex justify-content-between align-items-end pt-1 border-top border-light-subtle">
                          <div>
                            <span class="text-muted d-block" style="font-size: 0.7rem;">Estimasi Ongkos</span>
                            <span class="fw-bold text-gold small">{{ item.cost || '-' }}</span>
                          </div>
                          <span v-if="item.jenis" class="badge bg-gold-light text-gold text-capitalize px-2 py-1 rounded" style="font-size: 0.7rem;">{{ item.jenis }}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Pagination Custom -->
                <div v-if="totalPagesCustom > 1" class="d-flex justify-content-center mt-4">
                  <nav aria-label="Page navigation">
                    <ul class="pagination pagination-sm mb-0">
                      <li class="page-item" :class="{ disabled: currentPageCustom === 1 }">
                        <a class="page-link" href="#" @click.prevent="currentPageCustom--">
                          <i class="bi bi-chevron-left"></i>
                        </a>
                      </li>
                      <li
                        v-for="page in totalPagesCustom"
                        :key="page"
                        class="page-item"
                        :class="{ active: currentPageCustom === page }"
                      >
                        <a class="page-link" href="#" @click.prevent="currentPageCustom = page">{{ page }}</a>
                      </li>
                      <li class="page-item" :class="{ disabled: currentPageCustom === totalPagesCustom }">
                        <a class="page-link" href="#" @click.prevent="currentPageCustom++">
                          <i class="bi bi-chevron-right"></i>
                        </a>
                      </li>
                    </ul>
                  </nav>
                </div>
              </template>
            </div>

            <!-- TAB 4: HARGA AKSESORIS -->
            <div v-else-if="activeTab === 'aksesoris'" key="aksesoris" class="tab-pane-content">
              <div class="d-flex flex-column flex-md-row justify-content-md-between align-items-md-center mb-4 gap-3">
                <div>
                  <h5 class="fw-extrabold text-dark mb-1 text-nowrap">
                    <i class="bi bi-gem text-gold me-2"></i>Harga Aksesoris per Gram / Pcs
                  </h5>
                  <p class="text-muted small mb-0 text-nowrap">Daftar harga jual kelengkapan aksesoris perhiasan pendukung.</p>
                </div>
                <button v-if="canEdit" class="btn btn-gold btn-add-responsive px-3 d-flex align-items-center gap-2" @click="openAddAksesorisModal">
                  <i class="bi bi-plus-circle"></i> Tambah Aksesoris
                </button>
              </div>

              <!-- Accessories Table (Desktop view) -->
              <div class="d-none d-sm-block card border-0 shadow-sm rounded-4 overflow-hidden border border-light">
                <div class="table-responsive">
                  <table class="table table-hover align-middle mb-0 custom-accessories-table">
                    <thead class="bg-light">
                      <tr>
                        <th class="px-4 py-3 fw-extrabold text-secondary small text-uppercase" style="width: 25%; min-width: 220px;">Nama Aksesoris</th>
                        <th class="px-4 py-3 fw-extrabold text-secondary small text-uppercase text-end" style="width: 15%; min-width: 130px;">Harga</th>
                        <th class="px-4 py-3 fw-extrabold text-secondary small text-uppercase ps-5" style="width: 45%; min-width: 200px;">Keterangan</th>
                        <th v-if="canEdit" class="px-4 py-3 fw-extrabold text-secondary small text-uppercase text-center" style="width: 10%; min-width: 100px;">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="item in data.hargaAksesoris" :key="item.id">
                        <td class="px-4 py-3 fw-bold text-dark">
                          <div class="d-flex align-items-center gap-2">
                            <span class="aks-icon-circle bg-gold-light d-flex align-items-center justify-content-center rounded-circle">
                              <i class="bi bi-gift text-gold"></i>
                            </span>
                            {{ item.name }}
                          </div>
                        </td>
                        <td class="px-4 py-3 fw-extrabold text-gold text-end fs-6">
                          Rp {{ formatNumber(item.pricePerGram) }}
                        </td>
                        <td class="px-4 py-3 text-muted small ps-5">
                          {{ item.notes || '-' }}
                        </td>
                        <td v-if="canEdit" class="px-4 py-3 text-center">
                          <div class="d-flex gap-2 justify-content-center">
                            <button class="btn btn-sm btn-outline-primary rounded-circle p-2 d-flex align-items-center justify-content-center" style="width: 32px; height: 32px" @click="openEditAksesorisModal(item)">
                              <i class="bi bi-pencil-fill small"></i>
                            </button>
                            <button class="btn btn-sm btn-outline-danger rounded-circle p-2 d-flex align-items-center justify-content-center" style="width: 32px; height: 32px" @click="deleteAksesorisItem(item.id)">
                              <i class="bi bi-trash-fill small"></i>
                            </button>
                          </div>
                        </td>
                      </tr>
                      <tr v-if="!data.hargaAksesoris?.length">
                        <td colspan="4" class="text-center py-4 text-muted">Belum ada data aksesoris.</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <!-- Accessories List (Mobile view) -->
              <div class="d-block d-sm-none d-flex flex-column gap-3">
                <div v-for="item in data.hargaAksesoris" :key="item.id" class="card border-0 shadow-sm p-3 rounded-4 interactive-card position-relative border border-light">
                  <div class="d-flex align-items-center justify-content-between mb-2 pb-2 border-bottom border-light">
                    <div class="d-flex align-items-center gap-2">
                      <span class="aks-icon-circle bg-gold-light d-flex align-items-center justify-content-center rounded-circle">
                        <i class="bi bi-gift text-gold"></i>
                      </span>
                      <span class="fw-bold text-dark" style="font-size: 0.95rem;">{{ item.name }}</span>
                    </div>
                    <div v-if="canEdit" class="d-flex gap-2">
                      <button class="btn btn-sm btn-outline-primary rounded-circle p-2 d-flex align-items-center justify-content-center" style="width: 28px; height: 28px" @click="openEditAksesorisModal(item)">
                        <i class="bi bi-pencil-fill" style="font-size: 0.75rem;"></i>
                      </button>
                      <button class="btn btn-sm btn-outline-danger rounded-circle p-2 d-flex align-items-center justify-content-center" style="width: 28px; height: 28px" @click="deleteAksesorisItem(item.id)">
                        <i class="bi bi-trash-fill" style="font-size: 0.75rem;"></i>
                      </button>
                    </div>
                  </div>
                  <div class="row g-2">
                    <div class="col-4">
                      <span class="text-muted d-block" style="font-size: 0.72rem;">Harga</span>
                      <span class="fw-extrabold text-gold" style="font-size: 0.9rem;">Rp {{ formatNumber(item.pricePerGram) }}</span>
                    </div>
                    <div class="col-8 border-start border-light ps-3">
                      <span class="text-muted d-block" style="font-size: 0.72rem;">Keterangan</span>
                      <span class="text-secondary" style="font-size: 0.82rem; line-height: 1.3;">{{ item.notes || '-' }}</span>
                    </div>
                  </div>
                </div>
                <div v-if="!data.hargaAksesoris?.length" class="text-center py-4 text-muted border rounded-4 bg-light shadow-sm">
                  Belum ada data aksesoris.
                </div>
              </div>
            </div>

          </transition>
        </template>
      </div>

      <!-- Footer Info Last Update -->
      <div v-if="!loading && (meta.lastUpdated || meta.updatedBy)" class="card-footer bg-light border-0 py-3 px-4 d-flex justify-content-between align-items-center flex-wrap gap-2 text-muted small">
        <span>Terakhir diperbarui: <strong>{{ formatDateTime(meta.lastUpdated) }}</strong></span>
      </div>
    </div>

    <!-- MODAL 0: CRUD TOPIK OPERASIONAL -->
    <div class="modal fade" id="topicModal" ref="topicModalRef" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-dialog-centered modal-lg">
        <div class="modal-content border-0 shadow rounded-4">
          <div class="modal-header border-bottom border-light">
            <h5 class="modal-title fw-extrabold text-dark d-flex align-items-center gap-2">
              <i class="bi bi-journal-text text-gold"></i>
              {{ editingTopicId ? 'Edit Topik Operasional' : 'Tambah Topik Operasional' }}
            </h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
          </div>
          <form @submit.prevent="saveTopic">
            <div class="modal-body py-3">
              <div class="row g-3 mb-3">
                <!-- Judul Topik -->
                <div class="col-12 col-md-6">
                  <label class="form-label small fw-bold text-secondary">Judul Topik</label>
                  <input
                    v-model="formTopic.title"
                    type="text"
                    class="form-control"
                    placeholder="Contoh: A. Buka Toko (Opening)"
                    required
                  />
                </div>

                <!-- Pilihan Icon -->
                <div class="col-12 col-sm-6 col-md-3">
                  <label class="form-label small fw-bold text-secondary">Ikon</label>
                  <select v-model="formTopic.icon" class="form-select">
                    <option v-for="opt in topicIconOptions" :key="opt.icon" :value="opt.icon">
                      {{ opt.label }}
                    </option>
                  </select>
                </div>

                <!-- Warna Aksen -->
                <div class="col-12 col-sm-6 col-md-3">
                  <label class="form-label small fw-bold text-secondary">Warna Aksen</label>
                  <select v-model="formTopic.color" class="form-select">
                    <option v-for="opt in topicColorOptions" :key="opt.value" :value="opt.value">
                      {{ opt.label }}
                    </option>
                  </select>
                </div>
              </div>

              <!-- Toolbar Tombol Format Bantuan -->
              <div class="mb-2">
                <div class="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-1">
                  <label class="form-label small fw-bold text-secondary mb-0">Isi / Ketentuan Topik</label>
                  <span class="text-muted" style="font-size: 0.75rem;">Gunakan tombol bantu di bawah untuk format cepat</span>
                </div>
                
                <div class="toolbar-container p-2 bg-light border rounded-3 d-flex flex-wrap align-items-center gap-2 mb-2">
                  <button
                    type="button"
                    class="btn btn-sm btn-white border shadow-xs d-flex align-items-center gap-1 py-1 px-2 rounded-2 font-monospace"
                    style="font-size: 0.78rem;"
                    @click="insertBulletToTopic"
                    title="Tambah Poin Bullet (*)"
                  >
                    <i class="bi bi-list-ul text-gold"></i>
                    <span>Bullet (•)</span>
                  </button>

                  <button
                    type="button"
                    class="btn btn-sm btn-white border shadow-xs d-flex align-items-center gap-1 py-1 px-2 rounded-2 font-monospace"
                    style="font-size: 0.78rem;"
                    @click="insertSubpointToTopic"
                    title="Tambah Sub-poin Bullet (   *)"
                  >
                    <i class="bi bi-arrow-return-right text-secondary"></i>
                    <span>Sub-bullet</span>
                  </button>

                  <button
                    type="button"
                    class="btn btn-sm btn-white border shadow-xs d-flex align-items-center gap-1 py-1 px-2 rounded-2 font-monospace"
                    style="font-size: 0.78rem;"
                    @click="insertNumberedToTopic"
                    title="Tambah Nomor Urut (1. )"
                  >
                    <i class="bi bi-list-ol text-gold"></i>
                    <span>Nomor (1.)</span>
                  </button>

                  <button
                    type="button"
                    class="btn btn-sm btn-white border shadow-xs d-flex align-items-center gap-1 py-1 px-2 rounded-2 font-monospace"
                    style="font-size: 0.78rem;"
                    @click="insertLetteredToTopic"
                    title="Tambah Sub-huruf (   a). )"
                  >
                    <i class="bi bi-fonts text-secondary"></i>
                    <span>Sub-huruf (a.)</span>
                  </button>

                  <button
                    type="button"
                    class="btn btn-sm btn-white border shadow-xs d-flex align-items-center gap-1 py-1 px-2 rounded-2 font-monospace"
                    style="font-size: 0.78rem;"
                    @click="insertBoldToTopic"
                    title="Format Teks Tebal (**teks**)"
                  >
                    <i class="bi bi-type-bold text-dark"></i>
                    <span>Tebal</span>
                  </button>

                  <button
                    type="button"
                    class="btn btn-sm btn-white border shadow-xs d-flex align-items-center gap-1 py-1 px-2 rounded-2 font-monospace"
                    style="font-size: 0.78rem;"
                    @click="insertCheckToTopic"
                    title="Tambah Checklist (✔ )"
                  >
                    <i class="bi bi-check2-circle text-success"></i>
                    <span>Centang</span>
                  </button>
                </div>

                <!-- Textarea Editor -->
                <textarea
                  ref="topicTextareaRef"
                  v-model="formTopic.content"
                  class="form-control font-monospace mb-2"
                  rows="6"
                  placeholder="Ketik isi ketentuan umum topik di sini... (Opsional jika menggunakan daftar poin di bawah)"
                ></textarea>
              </div>

              <!-- Kelola Poin & Foto Contoh Barang -->
              <div class="mt-4 pt-3 border-top border-light">
                <div class="d-flex align-items-center justify-content-between mb-3">
                  <div>
                    <label class="form-label small fw-bold text-dark mb-0 d-flex align-items-center gap-2">
                      <i class="bi bi-images text-gold fs-6"></i>
                      <span>Poin &amp; Foto Contoh Barang</span>
                    </label>
                    <p class="text-muted mb-0" style="font-size: 0.76rem;">
                      Tambahkan poin untuk melampirkan foto contoh barang yang dapat dilihat oleh staf.
                    </p>
                  </div>
                  <button
                    type="button"
                    class="btn btn-sm btn-outline-gold d-flex align-items-center gap-2 px-3 py-2 rounded-pill fw-semibold shadow-xs"
                    @click="addNewPointToTopic"
                  >
                    <i class="bi bi-plus-circle-fill"></i>
                    <span>Tambah Poin</span>
                  </button>
                </div>

                <!-- Empty state jika belum ada poin -->
                <div v-if="!formTopic.points?.length" class="p-3 bg-light rounded-3 text-center border border-dashed border-light-subtle mb-3">
                  <i class="bi bi-images fs-3 text-gold-subtle d-block mb-1"></i>
                  <span class="small text-muted">Belum ada poin khusus berfoto. Klik "Tambah Poin" untuk membuat Poin 1, 2, dst.</span>
                </div>

                <!-- List Item Poin -->
                <div v-else class="d-flex flex-column gap-3 mb-3">
                  <div
                    v-for="(point, pIdx) in formTopic.points"
                    :key="point.id || pIdx"
                    class="card border border-light-subtle rounded-3 p-3 bg-light-subtle shadow-xs position-relative"
                  >
                    <!-- Header Poin -->
                    <div class="d-flex align-items-center justify-content-between mb-2">
                      <div class="d-flex align-items-center gap-2">
                        <span class="badge bg-gold-gradient rounded-pill px-2 py-1 fw-bold" style="font-size: 0.75rem;">
                          Poin {{ point.number || (pIdx + 1) }}
                        </span>
                        <div class="input-group input-group-sm" style="width: 110px;">
                          <span class="input-group-text bg-white text-muted py-0 px-2" style="font-size: 0.72rem;">No.</span>
                          <input
                            v-model="point.number"
                            type="text"
                            class="form-control form-control-sm py-1 px-2 font-monospace text-center"
                            placeholder="1"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        class="btn btn-link text-danger p-0 border-0 text-decoration-none small d-flex align-items-center gap-1"
                        @click="removePointFromTopic(pIdx)"
                        title="Hapus Poin Ini"
                      >
                        <i class="bi bi-trash"></i>
                        <span style="font-size: 0.75rem;">Hapus Poin</span>
                      </button>
                    </div>

                    <!-- Teks Poin -->
                    <div class="mb-2">
                      <textarea
                        v-model="point.text"
                        class="form-control form-control-sm"
                        rows="2"
                        placeholder="Ketik keterangan atau rincian untuk poin ini..."
                        required
                      ></textarea>
                    </div>

                    <!-- Galeri Foto Contoh Barang Section -->
                    <div class="p-2 bg-white border border-light-subtle rounded-3">
                      <div class="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-2">
                        <span class="small fw-bold text-secondary d-flex align-items-center gap-1">
                          <i class="bi bi-camera text-gold"></i>
                          <span>Foto Contoh Barang ({{ point.images?.length || 0 }})</span>
                        </span>
                        
                        <!-- Upload Button -->
                        <label class="btn btn-sm btn-gold d-inline-flex align-items-center gap-2 px-2 py-1 rounded-2 cursor-pointer mb-0">
                          <i class="bi bi-cloud-arrow-up"></i>
                          <span style="font-size: 0.78rem;">Unggah Foto</span>
                          <input
                            type="file"
                            multiple
                            accept="image/*"
                            class="d-none"
                            @change="handlePointImageUpload(pIdx, $event)"
                            :disabled="pointUploadProgress[point.id || ('point_' + pIdx)] > 0"
                          />
                        </label>
                      </div>

                      <!-- Upload Progress Bar -->
                      <div
                        v-if="pointUploadProgress[point.id || ('point_' + pIdx)] > 0"
                        class="progress mb-2"
                        style="height: 6px;"
                      >
                        <div
                          class="progress-bar bg-gold progress-bar-striped progress-bar-animated"
                          role="progressbar"
                          :style="{ width: pointUploadProgress[point.id || ('point_' + pIdx)] + '%' }"
                        ></div>
                      </div>

                      <!-- Thumbnail List -->
                      <div v-if="point.images && point.images.length" class="row row-cols-2 row-cols-sm-3 row-cols-md-4 g-2">
                        <div v-for="(img, imgIdx) in point.images" :key="img.url || imgIdx" class="col">
                          <div class="point-img-card position-relative border rounded-2 overflow-hidden bg-light p-1">
                            <div class="position-relative" style="height: 75px;">
                              <img :src="img.url" class="w-100 h-100 object-fit-cover rounded-1" :alt="img.caption || 'contoh'" />
                              <button
                                type="button"
                                class="btn btn-dark position-absolute top-0 end-0 m-1 rounded-circle p-0 d-flex align-items-center justify-content-center shadow-sm"
                                style="width: 20px; height: 20px; font-size: 0.65rem;"
                                @click="removePointImage(pIdx, imgIdx)"
                                title="Hapus Foto"
                              >
                                <i class="bi bi-x text-white"></i>
                              </button>
                            </div>
                            <input
                              v-model="img.caption"
                              type="text"
                              class="form-control form-control-sm mt-1 px-1 py-1 border-0 bg-white"
                              style="font-size: 0.7rem;"
                              placeholder="Ket. foto..."
                            />
                          </div>
                        </div>
                      </div>
                      <div v-else class="text-center py-2 text-muted" style="font-size: 0.75rem;">
                        Belum ada foto contoh barang pada poin ini.
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Live Preview Container -->
              <div v-if="formTopic.content || formTopic.points?.length" class="mt-3">
                <div class="d-flex align-items-center justify-content-between mb-1">
                  <span class="small fw-bold text-secondary">
                    <i class="bi bi-eye text-gold me-1"></i>Live Preview Tampilan:
                  </span>
                </div>
                <div class="card border border-light-subtle rounded-3 p-3 bg-light-subtle shadow-xs">
                  <div class="d-flex align-items-center gap-2 pb-2 mb-2 border-bottom border-light">
                    <i :class="['bi', formTopic.icon || 'bi-journal-check', 'fs-6', 'text-' + (formTopic.color || 'gold')]"></i>
                    <span class="fw-bold text-dark small">{{ formTopic.title || 'Judul Topik' }}</span>
                  </div>
                  <div class="sop-card-body small text-secondary-emphasis lh-relaxed">
                    <div v-if="formTopic.content" v-html="renderTopicContent(formTopic.content)" :class="{ 'mb-3 pb-2 border-bottom border-light-subtle': formTopic.points?.length }"></div>
                    <div v-if="formTopic.points?.length" class="d-flex flex-column gap-2 mt-2">
                      <div v-for="(pt, pIdx) in formTopic.points" :key="pIdx" class="p-2 rounded-2 bg-white border border-light">
                        <div class="d-flex align-items-start gap-2">
                          <span class="badge bg-gold-gradient rounded-pill mt-1" style="font-size: 0.68rem; min-width: 1.4rem;">{{ pt.number || (pIdx + 1) }}</span>
                          <div class="flex-grow-1">
                            <span class="text-dark fw-medium" v-html="formatBold(pt.text) || 'Teks poin...'"></span>
                            <div v-if="pt.images?.length" class="mt-2">
                              <span class="badge bg-gold-subtle text-gold border border-gold-subtle rounded-pill px-2 py-1" style="font-size: 0.68rem;">
                                <i class="bi bi-images me-1"></i>{{ pt.images.length }} Foto Contoh Barang
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div class="modal-footer border-top border-light">
              <button type="button" class="btn btn-secondary px-3" data-bs-dismiss="modal">Batal</button>
              <button type="submit" class="btn btn-gold px-4" :disabled="saving">
                <span v-if="saving" class="spinner-border spinner-border-sm me-1"></span>
                Simpan Topik
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>

    <!-- MODAL 1: CRUD ONGKOS SERVIS -->
    <div class="modal fade" id="ongkosModal" ref="ongkosModalRef" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content border-0 shadow rounded-4">
          <div class="modal-header border-bottom border-light">
            <h5 class="modal-title fw-extrabold text-dark">{{ editingId ? 'Edit Tarif Servis' : 'Tambah Tarif Servis' }}</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
          </div>
          <form @submit.prevent="saveOngkos">
            <div class="modal-body py-3">
              <div class="mb-3">
                <label class="form-label small fw-bold text-secondary">Jenis Servis</label>
                <input v-model="formOngkos.name" type="text" class="form-control" placeholder="Contoh: Patri Emas" required />
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-secondary">Estimasi Ongkos (Rp)</label>
                <input v-model.number="formOngkos.cost" type="number" class="form-control" placeholder="Contoh: 50000" min="0" required />
              </div>
            </div>
            <div class="modal-footer border-top border-light">
              <button type="button" class="btn btn-secondary px-3" data-bs-dismiss="modal">Batal</button>
              <button type="submit" class="btn btn-gold px-4" :disabled="saving">
                <span v-if="saving" class="spinner-border spinner-border-sm me-1"></span>
                Simpan
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>

    <!-- MODAL 2: CRUD BARANG BISA DISERVIS -->
    <div class="modal fade" id="bisaModal" ref="bisaModalRef" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content border-0 shadow rounded-4">
          <div class="modal-header border-bottom border-light">
            <h5 class="modal-title fw-extrabold text-dark">{{ editingId ? 'Edit Info Barang Bisa Servis' : 'Tambah Info Barang Bisa Servis' }}</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
          </div>
          <form @submit.prevent="saveBisa">
            <div class="modal-body py-3">
              <div class="mb-3">
                <label class="form-label small fw-bold text-secondary">Nama Barang / Masalah</label>
                <input v-model="formBisa.name" type="text" class="form-control" placeholder="Contoh: Cincin Patah" required />
              </div>
              <div class="mb-3 dropdown-form-bisa-container position-relative">
                <label class="form-label small fw-bold text-secondary">Jenis Barang</label>
                <div class="position-relative">
                  <button type="button" class="form-select soft-select w-100 d-flex align-items-center justify-content-between text-start" style="height: 38px;" @click.stop="isOpenFormBisa = !isOpenFormBisa">
                    <span :class="formBisa.jenis ? 'text-capitalize text-dark' : 'text-muted'">
                      {{ getJenisLabel(formBisa.jenis) || 'Pilih jenis barang...' }}
                    </span>
                  </button>
                  <transition name="dropdown-fade">
                    <ul v-if="isOpenFormBisa" class="custom-dropdown-menu shadow border-0 py-2 position-absolute start-0 mt-1 z-3 rounded-3 list-unstyled m-0" style="max-height: 200px; overflow-y: auto;">
                      <li v-for="opt in jenisOptions" :key="opt.value" class="px-3 py-2 dropdown-item-custom" :class="{ active: formBisa.jenis === opt.value }" @click="selectFormBisa(opt.value)">
                        {{ opt.label }}
                      </li>
                    </ul>
                  </transition>
                </div>
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-secondary">Deskripsi Perbaikan</label>
                <textarea v-model="formBisa.description" class="form-control" rows="3" placeholder="Jelaskan detail perbaikan..."></textarea>
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-secondary">Ongkos</label>
                <input v-model="formBisa.cost" type="text" class="form-control" placeholder="Contoh: Rp 30.000 - Rp 50.000" required />
              </div>
              <div class="mb-2">
                <label class="form-label small fw-bold text-secondary">Contoh Gambar</label>
                <div class="d-flex align-items-center gap-3">
                  <div class="upload-preview bg-light border rounded d-flex align-items-center justify-content-center overflow-hidden" style="width: 80px; height: 80px">
                    <img v-if="imagePreview" :src="imagePreview" class="img-fluid object-fit-cover w-100 h-100" />
                    <img v-else-if="formBisa.imageUrl" :src="formBisa.imageUrl" class="img-fluid object-fit-cover w-100 h-100" />
                    <i v-else class="bi bi-image text-muted fs-3"></i>
                  </div>
                  <div class="flex-grow-1">
                    <input type="file" ref="fileInputBisa" class="form-control form-control-sm" accept="image/*" @change="handleFileChange" />
                    <span class="small text-muted d-block" style="font-size: 0.72rem">Format: JPG, PNG. Maks: 3MB.</span>
                    <button v-if="imagePreview || formBisa.imageUrl" type="button" class="btn btn-sm btn-outline-danger mt-2 px-2 py-1 rounded" style="font-size: 0.75rem;" @click="clearPhotoBisa">
                      <i class="bi bi-trash me-1"></i> Hapus Foto
                    </button>
                  </div>
                </div>
                <div v-if="uploadProgress > 0" class="progress mt-2" style="height: 6px">
                  <div class="progress-bar bg-gold" role="progressbar" :style="{ width: uploadProgress + '%' }"></div>
                </div>
              </div>
            </div>
            <div class="modal-footer border-top border-light">
              <button type="button" class="btn btn-secondary px-3" data-bs-dismiss="modal">Batal</button>
              <button type="submit" class="btn btn-gold px-4" :disabled="saving">
                <span v-if="saving" class="spinner-border spinner-border-sm me-1"></span>
                Simpan
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>

    <!-- MODAL 3: CRUD BARANG TIDAK BISA DISERVIS -->
    <div class="modal fade" id="tidakBisaModal" ref="tidakBisaModalRef" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content border-0 shadow rounded-4">
          <div class="modal-header border-bottom border-light">
            <h5 class="modal-title fw-extrabold text-dark">{{ editingId ? 'Edit Info Barang Tidak Bisa Servis' : 'Tambah Info Barang Tidak Bisa Servis' }}</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
          </div>
          <form @submit.prevent="saveTidakBisa">
            <div class="modal-body py-3">
              <div class="mb-3">
                <label class="form-label small fw-bold text-secondary">Nama Barang</label>
                <input v-model="formTidakBisa.name" type="text" class="form-control" placeholder="Contoh: Perhiasan Perak" required />
              </div>
              <div class="mb-3 dropdown-form-tidakbisa-container position-relative">
                <label class="form-label small fw-bold text-secondary">Jenis Barang</label>
                <div class="position-relative">
                  <button type="button" class="form-select soft-select w-100 d-flex align-items-center justify-content-between text-start" style="height: 38px;" @click.stop="isOpenFormTidakBisa = !isOpenFormTidakBisa">
                    <span :class="formTidakBisa.jenis ? 'text-capitalize text-dark' : 'text-muted'">
                      {{ getJenisLabel(formTidakBisa.jenis) || 'Pilih jenis barang...' }}
                    </span>
                  </button>
                  <transition name="dropdown-fade">
                    <ul v-if="isOpenFormTidakBisa" class="custom-dropdown-menu shadow border-0 py-2 position-absolute start-0 mt-1 z-3 rounded-3 list-unstyled m-0" style="max-height: 200px; overflow-y: auto;">
                      <li v-for="opt in jenisOptions" :key="opt.value" class="px-3 py-2 dropdown-item-custom" :class="{ active: formTidakBisa.jenis === opt.value }" @click="selectFormTidakBisa(opt.value)">
                        {{ opt.label }}
                      </li>
                    </ul>
                  </transition>
                </div>
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-secondary">Kadar / Bahan</label>
                <input v-model="formTidakBisa.kadar" type="text" class="form-control" placeholder="Contoh: Perak / Imitasi / Alpaka" required />
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-secondary">Alasan Penolakan</label>
                <textarea v-model="formTidakBisa.reason" class="form-control" rows="3" placeholder="Tuliskan alasannya..."></textarea>
              </div>
              <div class="mb-2">
                <label class="form-label small fw-bold text-secondary">Foto Barang</label>
                <div class="d-flex align-items-center gap-3">
                  <div class="upload-preview bg-light border rounded d-flex align-items-center justify-content-center overflow-hidden" style="width: 80px; height: 80px">
                    <img v-if="imagePreview" :src="imagePreview" class="img-fluid object-fit-cover w-100 h-100" />
                    <img v-else-if="formTidakBisa.imageUrl" :src="formTidakBisa.imageUrl" class="img-fluid object-fit-cover w-100 h-100" />
                    <i v-else class="bi bi-image text-muted fs-3"></i>
                  </div>
                  <div class="flex-grow-1">
                    <input type="file" ref="fileInputTidakBisa" class="form-control form-control-sm" accept="image/*" @change="handleFileChange" />
                    <span class="small text-muted d-block" style="font-size: 0.72rem">Format: JPG, PNG. Maks: 3MB.</span>
                    <button v-if="imagePreview || formTidakBisa.imageUrl" type="button" class="btn btn-sm btn-outline-danger mt-2 px-2 py-1 rounded" style="font-size: 0.75rem;" @click="clearPhotoTidakBisa">
                      <i class="bi bi-trash me-1"></i> Hapus Foto
                    </button>
                  </div>
                </div>
                <div v-if="uploadProgress > 0" class="progress mt-2" style="height: 6px">
                  <div class="progress-bar bg-gold" role="progressbar" :style="{ width: uploadProgress + '%' }"></div>
                </div>
              </div>
            </div>
            <div class="modal-footer border-top border-light">
              <button type="button" class="btn btn-secondary px-3" data-bs-dismiss="modal">Batal</button>
              <button type="submit" class="btn btn-gold px-4" :disabled="saving">
                <span v-if="saving" class="spinner-border spinner-border-sm me-1"></span>
                Simpan
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>

    <!-- MODAL 5: CRUD BARANG CUSTOM SERVIS -->
    <div class="modal fade" id="customModal" ref="customModalRef" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content border-0 shadow rounded-4">
          <div class="modal-header border-bottom border-light">
            <h5 class="modal-title fw-extrabold text-dark">{{ editingId ? 'Edit Info Barang Custom' : 'Tambah Info Barang Custom' }}</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
          </div>
          <form @submit.prevent="saveCustom">
            <div class="modal-body py-3">
              <div class="mb-3">
                <label class="form-label small fw-bold text-secondary">Nama Barang / Masalah</label>
                <input v-model="formCustom.name" type="text" class="form-control" placeholder="Contoh: Custom Cincin Nama" required />
              </div>
              <div class="mb-3 dropdown-form-custom-container position-relative">
                <label class="form-label small fw-bold text-secondary">Jenis Barang</label>
                <div class="position-relative">
                  <button type="button" class="form-select soft-select w-100 d-flex align-items-center justify-content-between text-start" style="height: 38px;" @click.stop="isOpenFormCustom = !isOpenFormCustom">
                    <span :class="formCustom.jenis ? 'text-capitalize text-dark' : 'text-muted'">
                      {{ getJenisLabel(formCustom.jenis) || 'Pilih jenis barang...' }}
                    </span>
                  </button>
                  <transition name="dropdown-fade">
                    <ul v-if="isOpenFormCustom" class="custom-dropdown-menu shadow border-0 py-2 position-absolute start-0 mt-1 z-3 rounded-3 list-unstyled m-0" style="max-height: 200px; overflow-y: auto;">
                      <li v-for="opt in jenisOptions" :key="opt.value" class="px-3 py-2 dropdown-item-custom" :class="{ active: formCustom.jenis === opt.value }" @click="selectFormCustom(opt.value)">
                        {{ opt.label }}
                      </li>
                    </ul>
                  </transition>
                </div>
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-secondary">Deskripsi Custom</label>
                <textarea v-model="formCustom.description" class="form-control" rows="3" placeholder="Jelaskan detail custom..."></textarea>
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-secondary">Ongkos</label>
                <input v-model="formCustom.cost" type="text" class="form-control" placeholder="Contoh: Rp 1.000.000 - Rp 2.000.0000" required />
              </div>
              <div class="mb-2">
                <label class="form-label small fw-bold text-secondary">Contoh Gambar</label>
                <div class="d-flex align-items-center gap-3">
                  <div class="upload-preview bg-light border rounded d-flex align-items-center justify-content-center overflow-hidden" style="width: 80px; height: 80px">
                    <img v-if="imagePreview" :src="imagePreview" class="img-fluid object-fit-cover w-100 h-100" />
                    <img v-else-if="formCustom.imageUrl" :src="formCustom.imageUrl" class="img-fluid object-fit-cover w-100 h-100" />
                    <i v-else class="bi bi-image text-muted fs-3"></i>
                  </div>
                  <div class="flex-grow-1">
                    <input type="file" ref="fileInputCustom" class="form-control form-control-sm" accept="image/*" @change="handleFileChange" />
                    <span class="small text-muted d-block" style="font-size: 0.72rem">Format: JPG, PNG. Maks: 3MB.</span>
                    <button v-if="imagePreview || formCustom.imageUrl" type="button" class="btn btn-sm btn-outline-danger mt-2 px-2 py-1 rounded" style="font-size: 0.75rem;" @click="clearPhotoCustom">
                      <i class="bi bi-trash me-1"></i> Hapus Foto
                    </button>
                  </div>
                </div>
                <div v-if="uploadProgress > 0" class="progress mt-2" style="height: 6px">
                  <div class="progress-bar bg-gold" role="progressbar" :style="{ width: uploadProgress + '%' }"></div>
                </div>
              </div>
            </div>
            <div class="modal-footer border-top border-light">
              <button type="button" class="btn btn-secondary px-3" data-bs-dismiss="modal">Batal</button>
              <button type="submit" class="btn btn-gold px-4" :disabled="saving">
                <span v-if="saving" class="spinner-border spinner-border-sm me-1"></span>
                Simpan
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>

    <!-- MODAL 4: CRUD HARGA AKSESORIS -->
    <div class="modal fade" id="aksesorisModal" ref="aksesorisModalRef" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content border-0 shadow rounded-4">
          <div class="modal-header border-bottom border-light">
            <h5 class="modal-title fw-extrabold text-dark">{{ editingId ? 'Edit Data Aksesoris' : 'Tambah Data Aksesoris' }}</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
          </div>
          <form @submit.prevent="saveAksesoris">
            <div class="modal-body py-3">
              <div class="mb-3">
                <label class="form-label small fw-bold text-secondary">Nama Aksesoris</label>
                <input v-model="formAksesoris.name" type="text" class="form-control" placeholder="Contoh: Kotak Cincin Beludru" required />
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-secondary">Harga (Rp)</label>
                <input v-model.number="formAksesoris.pricePerGram" type="number" class="form-control" placeholder="Contoh: 15000" min="0" required />
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-secondary">Keterangan / Satuan</label>
                <input v-model="formAksesoris.notes" type="text" class="form-control" placeholder="Contoh: Per Gram perhiasan, atau per pcs" />
              </div>
            </div>
            <div class="modal-footer border-top border-light">
              <button type="button" class="btn btn-secondary px-3" data-bs-dismiss="modal">Batal</button>
              <button type="submit" class="btn btn-gold px-4" :disabled="saving">
                <span v-if="saving" class="spinner-border spinner-border-sm me-1"></span>
                Simpan
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>

    <!-- MODAL: ATUR URUTAN TOPIK OPERASIONAL -->
    <div class="modal fade" id="reorderOpsModal" ref="reorderModalRef" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-dialog-centered modal-lg">
        <div class="modal-content border-0 shadow rounded-4">
          <div class="modal-header border-bottom border-light">
            <h5 class="modal-title fw-extrabold text-dark d-flex align-items-center gap-2">
              <i class="bi bi-arrow-down-up text-gold"></i>
              Atur Susunan &amp; Posisi Card Topik
            </h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
          </div>
          <div class="modal-body py-3">
            <div class="alert alert-light border border-light-subtle rounded-3 p-2 mb-3 d-flex align-items-center gap-2 small text-muted">
              <i class="bi bi-info-circle text-gold fs-5 flex-shrink-0"></i>
              <span>Geser item secara langsung (Drag &amp; Drop) atau gunakan tombol panah <i class="bi bi-arrow-up text-dark fw-bold"></i> / <i class="bi bi-arrow-down text-dark fw-bold"></i> untuk menyesuaikan letak urutan card.</span>
            </div>

            <div class="reorder-list d-flex flex-column gap-2" style="max-height: 55vh; overflow-y: auto;">
              <div
                v-for="(topic, idx) in tempOpsOrder"
                :key="topic.id"
                class="reorder-item p-2 px-3 bg-white border border-light-subtle rounded-3 d-flex align-items-center justify-content-between gap-2 shadow-xs transition-all"
                :class="{ 'opacity-50 border-gold': draggedItemIndex === idx }"
                draggable="true"
                @dragstart="onTopicDragStart(idx, $event)"
                @dragover="onTopicDragOver(idx, $event)"
                @drop="onTopicDrop(idx)"
              >
                <div class="d-flex align-items-center gap-2 min-w-0 flex-grow-1">
                  <!-- Drag Handle -->
                  <div class="drag-handle text-muted cursor-grab d-flex align-items-center px-1" title="Geser">
                    <i class="bi bi-grip-vertical fs-5"></i>
                  </div>
                  <!-- Index Number Badge -->
                  <span class="badge bg-light text-dark border fw-bold rounded-pill px-2 py-1" style="font-size: 0.78rem;">
                    {{ idx + 1 }}
                  </span>
                  <!-- Topic Icon -->
                  <div class="sop-icon-circle bg-light rounded-circle d-flex align-items-center justify-content-center flex-shrink-0" style="width: 32px; height: 32px;">
                    <i :class="['bi', topic.icon || 'bi-journal-check', 'small', 'text-' + (topic.color || 'gold')]"></i>
                  </div>
                  <!-- Topic Title -->
                  <span class="fw-bold text-dark text-truncate small">{{ topic.title }}</span>
                </div>

                <!-- Up / Down Action Buttons -->
                <div class="d-flex align-items-center gap-1 flex-shrink-0">
                  <button
                    type="button"
                    class="btn btn-sm btn-light border p-1 px-2 rounded-2"
                    :disabled="idx === 0"
                    @click="moveTempTopicUp(idx)"
                    title="Geser Naik"
                  >
                    <i class="bi bi-arrow-up"></i>
                  </button>
                  <button
                    type="button"
                    class="btn btn-sm btn-light border p-1 px-2 rounded-2"
                    :disabled="idx === tempOpsOrder.length - 1"
                    @click="moveTempTopicDown(idx)"
                    title="Geser Turun"
                  >
                    <i class="bi bi-arrow-down"></i>
                  </button>
                </div>
              </div>
            </div>
          </div>
          <div class="modal-footer border-top border-light">
            <button type="button" class="btn btn-secondary px-3" data-bs-dismiss="modal">Batal</button>
            <button type="button" class="btn btn-gold px-4" :disabled="saving" @click="saveReorderedOps">
              <span v-if="saving" class="spinner-border spinner-border-sm me-1"></span>
              Simpan Urutan
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- MODAL: PENGATURAN AKSES EDIT (SUPERVISOR) -->
    <div class="modal fade" id="accessSettingsModal" ref="accessModalRef" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content border-0 shadow rounded-4">
          <div class="modal-header border-bottom border-light">
            <h5 class="modal-title fw-extrabold text-dark d-flex align-items-center gap-2">
              <i class="bi bi-shield-lock-fill text-gold"></i>
              Kelola Hak Akses Edit
            </h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
          </div>
          <div class="modal-body py-3">
            <div class="alert alert-light border border-light-subtle rounded-3 p-3 mb-3 small">
              <div class="fw-bold text-dark mb-1 d-flex align-items-center gap-2">
                <i class="bi bi-shield-check text-success"></i> Role Supervisor (Akses Penuh)
              </div>
              <p class="text-muted mb-0">
                User dengan role <strong>Supervisor</strong> otomatis memiliki hak edit data toko &amp; informasi operasional. Anda dapat menambahkan email/username staf lain di bawah ini agar dapat mengedit data.
              </p>
            </div>

            <!-- Input Tambah User / Email -->
            <label class="form-label small fw-bold text-secondary mb-1">Tambah Pengguna yang Diizinkan Edit</label>
            <div class="input-group mb-3">
              <input
                v-model="newEditorInput"
                type="text"
                class="form-control"
                placeholder="Masukkan Email atau Username staf..."
                @keydown.enter.prevent="addAllowedEditor()"
              />
              <button class="btn btn-gold px-3" type="button" @click="addAllowedEditor()">
                <i class="bi bi-plus-lg"></i> Tambah
              </button>
            </div>

            <!-- Quick Add from System Users -->
            <div v-if="systemUsersList.length" class="mb-3">
              <label class="form-label text-muted fw-semibold" style="font-size: 0.75rem;">Pilih Cepat dari Staf Terdaftar:</label>
              <div class="d-flex flex-wrap gap-2" style="max-height: 100px; overflow-y: auto;">
                <button
                  v-for="u in systemUsersList"
                  :key="u.email || u.username"
                  type="button"
                  class="btn btn-sm btn-white border py-1 px-2 rounded-pill font-monospace"
                  style="font-size: 0.75rem;"
                  @click="addAllowedEditor(u.email || u.username)"
                >
                  + {{ u.name }} ({{ u.email || u.username }})
                </button>
              </div>
            </div>

            <!-- List Allowed Users -->
            <label class="form-label small fw-bold text-secondary mb-1">Daftar Pengguna Tambahan:</label>
            <div v-if="!tempAllowedEditors.length" class="p-3 bg-light border border-light-subtle rounded-3 text-center text-muted small">
              Belum ada pengguna tambahan yang ditambahkan. Hanya Supervisor yang bisa mengedit.
            </div>
            <div v-else class="d-flex flex-column gap-2" style="max-height: 200px; overflow-y: auto;">
              <div
                v-for="(editor, idx) in tempAllowedEditors"
                :key="idx"
                class="p-2 px-3 bg-light border border-light-subtle rounded-3 d-flex align-items-center justify-content-between gap-2"
              >
                <div class="d-flex align-items-center gap-2 text-truncate">
                  <i class="bi bi-person-check-fill text-gold"></i>
                  <span class="small fw-semibold text-dark font-monospace text-truncate">{{ editor }}</span>
                </div>
                <button
                  type="button"
                  class="btn btn-link text-danger p-0 border-0"
                  title="Hapus Hak Akses"
                  @click="removeAllowedEditor(idx)"
                >
                  <i class="bi bi-trash fs-6"></i>
                </button>
              </div>
            </div>
          </div>
          <div class="modal-footer border-top border-light">
            <button type="button" class="btn btn-secondary px-3" data-bs-dismiss="modal">Batal</button>
            <button type="button" class="btn btn-gold px-4" :disabled="saving" @click="saveAllowedEditors">
              <span v-if="saving" class="spinner-border spinner-border-sm me-1"></span>
              Simpan Pengaturan
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- IMAGE PREVIEW MODAL -->
    <div class="modal fade" id="imagePreviewModal" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-dialog-centered modal-lg">
        <div class="modal-content bg-transparent border-0">
          <div class="modal-body p-0 text-center">
            <div class="position-relative d-inline-block">
              <button type="button" class="btn btn-dark position-absolute top-0 end-0 m-3 shadow-lg rounded-circle d-flex align-items-center justify-content-center" data-bs-dismiss="modal" aria-label="Close" style="width: 36px; height: 36px; z-index: 1055; padding: 0;">
                <i class="bi bi-x fs-3 text-white"></i>
              </button>
              <img :src="previewModalImageUrl" class="img-fluid rounded-4 shadow-lg" style="max-height: 85vh; object-fit: contain;" />
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- CUSTOM STYLISH LIGHTBOX MODAL (NON-BOOTSTRAP LUXURY DESIGN) -->
    <teleport to="body">
      <transition name="stylish-lightbox-fade">
        <div
          v-if="galleryState.isOpen"
          class="stylish-lightbox-overlay"
          @click.self="closeGallery"
        >
          <div class="stylish-lightbox-container">
            <!-- Header -->
            <div class="stylish-lightbox-header">
              <div class="d-flex align-items-center gap-2 min-w-0">
                <div class="stylish-header-title text-truncate">                  
                  <i class="bi bi-gem text-gold"></i>
                  {{ galleryState.activeTopic?.title || 'Contoh Barang' }}
                </div>
              </div>

              <div class="d-flex align-items-center gap-2 flex-shrink-0">
                <span class="stylish-counter">
                  <span class="text-gold fw-bold">{{ galleryState.activeImageIndex + 1 }}</span>
                  <span class="text-white-50">/</span>
                  <span>{{ currentGalleryImages.length }}</span>
                </span>

                <button
                  type="button"
                  class="stylish-btn-close"
                  @click="closeGallery"
                  title="Tutup Galeri (Esc)"
                >
                  <i class="bi bi-x-lg"></i>
                </button>
              </div>
            </div>

            <!-- Description -->
             
            <div v-if="galleryState.activePoint?.text" class="stylish-lightbox-desc">
              <i class="bi bi-info-circle text-gold me-2 mt-1 flex-shrink-0"></i>
              <span class="lh-sm">{{ galleryState.activePoint.text }}</span>
            </div>

            <!-- Stage / Main Image Display -->
            <div class="stylish-lightbox-stage position-relative">
              <!-- Left Arrow Button -->
              <button
                v-if="currentGalleryImages.length > 1"
                type="button"
                class="stylish-nav-btn stylish-nav-prev"
                @click.stop="prevGalleryImage"
                title="Foto Sebelumnya (←)"
              >
                <i class="bi bi-chevron-left"></i>
              </button>

              <!-- Image Frame -->
              <div class="stylish-image-frame">
                <transition name="image-slide-fade" mode="out-in">
                  <img
                    :key="currentGalleryImages[galleryState.activeImageIndex]?.url"
                    :src="currentGalleryImages[galleryState.activeImageIndex]?.url"
                    :alt="currentGalleryImages[galleryState.activeImageIndex]?.caption || 'Contoh Barang'"
                    class="stylish-main-img"
                  />
                </transition>
              </div>

              <!-- Right Arrow Button -->
              <button
                v-if="currentGalleryImages.length > 1"
                type="button"
                class="stylish-nav-btn stylish-nav-next"
                @click.stop="nextGalleryImage"
                title="Foto Berikutnya (→)"
              >
                <i class="bi bi-chevron-right"></i>
              </button>
            </div>

            <!-- Thumbnails Strip -->
            <div v-if="currentGalleryImages.length > 1" class="stylish-thumbs-strip">
              <div
                v-for="(img, idx) in currentGalleryImages"
                :key="idx"
                class="stylish-thumb-item"
                :class="{ active: galleryState.activeImageIndex === idx }"
                @click="galleryState.activeImageIndex = idx"
              >
                <img :src="img.url" :alt="img.caption || 'thumb'" />
                <div class="thumb-glow"></div>
              </div>
            </div>
          </div>
        </div>
      </transition>
    </teleport>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onUnmounted, watch } from "vue";
import { Modal } from "bootstrap";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/config/firebase";
import { useAuthStore } from "@/stores/auth";
import { useAlert } from "@/composables/useAlert";
import {
  fetchLayananToko,
  saveLayananToko,
  uploadLayananImage,
  deleteLayananImage
} from "@/services/layanan-toko-service";
import { fetchStoreSOP } from "@/services/toko-service";
import { DEFAULT_LAYANAN_TOKO } from "@/config/toko-defaults";

const auth = useAuthStore();
const { error: showError, confirm: confirmAlert, success: showSuccess } = useAlert();

// Loading states
const loading = ref(true);
const saving = ref(false);
const uploadProgress = ref(0);
const activeTab = ref("ops");

const tabs = [
  { id: "ops", label: "Informasi Operasional", icon: "bi-journal-check" },
  { id: "ongkos", label: "Ongkos Servis", icon: "bi-tag-fill" },
  { id: "bisa", label: "Barang Bisa Servis", icon: "bi-check-circle-fill" },
  { id: "tidak_bisa", label: "Barang Tidak Bisa Servis", icon: "bi-x-circle-fill" },
  { id: "custom", label: "Ongkos Custom", icon: "bi-hammer" },
  { id: "aksesoris", label: "Harga Aksesoris", icon: "bi-gem" }
];

// Document structure refs
const data = ref({
  ongkosServis: [],
  barangBisaServis: [],
  barangTidakBisaServis: [],
  barangCustomServis: [],
  hargaAksesoris: [],
  opsTopics: [],
  opsSOP: "",
  allowedEditors: []
});

const meta = ref({
  lastUpdated: null,
  updatedBy: ""
});

// Access controls (Only supervisor by default, plus user list configured in settings)
const isSupervisor = computed(() => {
  const role = String(auth.userRole || "").toLowerCase().trim();
  return role === "supervisor";
});

const isAllowedEditor = computed(() => {
  if (isSupervisor.value) return true;
  const userEmail = (auth.currentUser?.email || auth.user?.email || "").toLowerCase().trim();
  const username = (auth.user?.username || auth.user?.displayName || "").toLowerCase().trim();
  const allowedList = (data.value.allowedEditors || []).map(e => String(e).toLowerCase().trim());
  return (userEmail && allowedList.includes(userEmail)) || (username && allowedList.includes(username));
});

const canEdit = computed(() => isAllowedEditor.value);

// Filter & Categories Options
const filterJenisBisa = ref("");
const filterJenisTidakBisa = ref("");
const filterJenisCustom = ref("");
const searchQueryOngkos = ref("");
const searchQueryBisa = ref("");
const searchQueryTidakBisa = ref("");
const searchQueryCustom = ref("");
const searchQueryOps = ref("");
const isOpenBisa = ref(false);
const isOpenTidakBisa = ref(false);
const isOpenCustom = ref(false);
const isOpenFormBisa = ref(false);
const isOpenFormTidakBisa = ref(false);
const isOpenFormCustom = ref(false);

const topicIconOptions = [
  { icon: "bi-journal-check", label: "Journal Check" },
  { icon: "bi-door-open-fill", label: "Door Open" },
  { icon: "bi-cash-coin", label: "Cash & Coin" },
  { icon: "bi-box-seam-fill", label: "Box Seam" },
  { icon: "bi-tools", label: "Tools" },
  { icon: "bi-lock-fill", label: "Lock" },
  { icon: "bi-journal-bookmark-fill", label: "Journal Bookmark" },
  { icon: "bi-shield-check", label: "Shield Check" },
  { icon: "bi-people-fill", label: "People" },
  { icon: "bi-gem", label: "Gem / Diamond" }
];

const topicColorOptions = [
  { value: "gold", label: "Gold" },
  { value: "success", label: "Hijau" },
  { value: "warning", label: "Kuning" },
  { value: "danger", label: "Merah" },
  { value: "secondary", label: "Abu-abu" },
  { value: "info", label: "Biru Muda" },
  { value: "primary", label: "Biru" }
];

const filteredOpsTopics = computed(() => {
  const topics = data.value.opsTopics || [];
  if (!searchQueryOps.value.trim()) return topics;
  const q = searchQueryOps.value.toLowerCase().trim();
  return topics.filter(t =>
    (t.title && t.title.toLowerCase().includes(q)) ||
    (t.content && t.content.toLowerCase().includes(q))
  );
});

// 2-Column Masonry distribution (Desktop)
const colLeftOpsTopics = computed(() => {
  return filteredOpsTopics.value.filter((_, idx) => idx % 2 === 0);
});

const colRightOpsTopics = computed(() => {
  return filteredOpsTopics.value.filter((_, idx) => idx % 2 === 1);
});

const jenisOptions = [
  { value: "kalung", label: "Kalung" },
  { value: "liontin", label: "Liontin" },
  { value: "anting", label: "Anting" },
  { value: "cincin", label: "Cincin" },
  { value: "gelang", label: "Gelang" },
  { value: "giwang", label: "Giwang" }
];

const filteredBisa = computed(() => {
  let list = data.value.barangBisaServis || [];
  if (filterJenisBisa.value) {
    list = list.filter(item => item.jenis === filterJenisBisa.value);
  }
  if (searchQueryBisa.value.trim()) {
    const q = searchQueryBisa.value.toLowerCase().trim();
    list = list.filter(item => 
      item.name.toLowerCase().includes(q) || 
      (item.description && item.description.toLowerCase().includes(q))
    );
  }
  return list;
});

const filteredCustom = computed(() => {
  let list = data.value.barangCustomServis || [];
  if (filterJenisCustom.value) {
    list = list.filter(item => item.jenis === filterJenisCustom.value);
  }
  if (searchQueryCustom.value.trim()) {
    const q = searchQueryCustom.value.toLowerCase().trim();
    list = list.filter(item => 
      item.name.toLowerCase().includes(q) || 
      (item.description && item.description.toLowerCase().includes(q))
    );
  }
  return list;
});

function getJenisLabel(value) {
  if (!value) return "";
  const opt = jenisOptions.find(o => o.value === value);
  return opt ? opt.label : value;
}

function selectJenisBisa(val) {
  filterJenisBisa.value = val;
  isOpenBisa.value = false;
  currentPageBisa.value = 1;
}

function selectJenisTidakBisa(val) {
  filterJenisTidakBisa.value = val;
  isOpenTidakBisa.value = false;
  currentPageTidakBisa.value = 1;
}

function selectJenisCustom(val) {
  filterJenisCustom.value = val;
  isOpenCustom.value = false;
  currentPageCustom.value = 1;
}

function selectFormBisa(val) {
  formBisa.jenis = val;
  isOpenFormBisa.value = false;
}

// ── BARANG BISA SERVIS ACTIONS ──────────────────────────────────────────────
function selectFormTidakBisa(val) {
  formTidakBisa.jenis = val;
  isOpenFormTidakBisa.value = false;
}

function selectFormCustom(val) {
  formCustom.jenis = val;
  isOpenFormCustom.value = false;
}

function handleDocumentClick(e) {
  const dropdownBisa = document.querySelector(".dropdown-bisa-container");
  const dropdownTidakBisa = document.querySelector(".dropdown-tidakbisa-container");
  const dropdownCustom = document.querySelector(".dropdown-custom-container");
  const dropdownFormBisa = document.querySelector(".dropdown-form-bisa-container");
  const dropdownFormTidakBisa = document.querySelector(".dropdown-form-tidakbisa-container");
  const dropdownFormCustom = document.querySelector(".dropdown-form-custom-container");
  
  if (dropdownBisa && !dropdownBisa.contains(e.target)) {
    isOpenBisa.value = false;
  }
  if (dropdownTidakBisa && !dropdownTidakBisa.contains(e.target)) {
    isOpenTidakBisa.value = false;
  }
  if (dropdownCustom && !dropdownCustom.contains(e.target)) {
    isOpenCustom.value = false;
  }
  if (dropdownFormBisa && !dropdownFormBisa.contains(e.target)) {
    isOpenFormBisa.value = false;
  }
  if (dropdownFormTidakBisa && !dropdownFormTidakBisa.contains(e.target)) {
    isOpenFormTidakBisa.value = false;
  }
  if (dropdownFormCustom && !dropdownFormCustom.contains(e.target)) {
    isOpenFormCustom.value = false;
  }
}


const filteredTidakBisa = computed(() => {
  let list = data.value.barangTidakBisaServis || [];
  if (filterJenisTidakBisa.value) {
    list = list.filter(item => item.jenis === filterJenisTidakBisa.value);
  }
  if (searchQueryTidakBisa.value.trim()) {
    const q = searchQueryTidakBisa.value.toLowerCase().trim();
    list = list.filter(item => 
      item.name.toLowerCase().includes(q) || 
      (item.reason && item.reason.toLowerCase().includes(q))
    );
  }
  return list;
});

// Pagination States
const currentPageOngkos = ref(1);
const itemsPerPageOngkos = 15;

const currentPageBisa = ref(1);
const itemsPerPageBisa = 12;

const currentPageTidakBisa = ref(1);
const itemsPerPageTidakBisa = 12;

const currentPageCustom = ref(1);
const itemsPerPageCustom = 12;

const filteredOngkos = computed(() => {
  if (!searchQueryOngkos.value.trim()) return data.value.ongkosServis || [];
  const q = searchQueryOngkos.value.toLowerCase().trim();
  return (data.value.ongkosServis || []).filter(item => item.name.toLowerCase().includes(q));
});

const paginatedOngkos = computed(() => {
  const start = (currentPageOngkos.value - 1) * itemsPerPageOngkos;
  const end = start + itemsPerPageOngkos;
  return filteredOngkos.value.slice(start, end);
});

const totalPagesOngkos = computed(() => {
  return Math.ceil(filteredOngkos.value.length / itemsPerPageOngkos) || 1;
});

const paginatedBisa = computed(() => {
  const start = (currentPageBisa.value - 1) * itemsPerPageBisa;
  const end = start + itemsPerPageBisa;
  return filteredBisa.value.slice(start, end);
});

const totalPagesBisa = computed(() => {
  return Math.ceil(filteredBisa.value.length / itemsPerPageBisa) || 1;
});

const paginatedTidakBisa = computed(() => {
  const start = (currentPageTidakBisa.value - 1) * itemsPerPageTidakBisa;
  const end = start + itemsPerPageTidakBisa;
  return filteredTidakBisa.value.slice(start, end);
});

const totalPagesTidakBisa = computed(() => {
  return Math.ceil(filteredTidakBisa.value.length / itemsPerPageTidakBisa) || 1;
});

const paginatedCustom = computed(() => {
  const start = (currentPageCustom.value - 1) * itemsPerPageCustom;
  const end = start + itemsPerPageCustom;
  return filteredCustom.value.slice(start, end);
});

const totalPagesCustom = computed(() => {
  return Math.ceil(filteredCustom.value.length / itemsPerPageCustom) || 1;
});

// Reset active pages when tab changes
watch(activeTab, () => {
  currentPageOngkos.value = 1;
  currentPageBisa.value = 1;
  currentPageTidakBisa.value = 1;
  currentPageCustom.value = 1;
  searchQueryOngkos.value = "";
  searchQueryBisa.value = "";
  searchQueryTidakBisa.value = "";
  searchQueryCustom.value = "";
  searchQueryOps.value = "";
});

watch(searchQueryOngkos, () => {
  currentPageOngkos.value = 1;
});

watch(searchQueryBisa, () => {
  currentPageBisa.value = 1;
});

watch(searchQueryTidakBisa, () => {
  currentPageTidakBisa.value = 1;
});

watch(searchQueryCustom, () => {
  currentPageCustom.value = 1;
});

// Modal refs & editing states
const editingId = ref(null);
const editingTopicId = ref(null);
const fileToUpload = ref(null);
const imagePreview = ref("");
const fileInputBisa = ref(null);
const fileInputTidakBisa = ref(null);
const fileInputCustom = ref(null);
const previewModalImageUrl = ref("");

// Forms
const formTopic = reactive({ id: "", title: "", icon: "bi-journal-check", color: "gold", content: "", points: [] });
const pointUploadProgress = reactive({});

// Stylish Gallery Lightbox State
const galleryState = reactive({
  isOpen: false,
  activeTopic: null,
  activePoint: null,
  activeImageIndex: 0
});

const currentGalleryImages = computed(() => {
  return galleryState.activePoint?.images || [];
});

const formOngkos = reactive({ name: "", cost: 0 });
const formBisa = reactive({ name: "", description: "", cost: "", imageUrl: "", imagePath: "", jenis: "" });
const formTidakBisa = reactive({ name: "", kadar: "", reason: "", imageUrl: "", imagePath: "", jenis: "" });
const formCustom = reactive({ name: "", description: "", cost: "", imageUrl: "", imagePath: "", jenis: "" });
const formAksesoris = reactive({ name: "", pricePerGram: 0, notes: "" });

// DOM refs for Modals
const topicModalRef = ref(null);
const topicTextareaRef = ref(null);
const ongkosModalRef = ref(null);
const bisaModalRef = ref(null);
const tidakBisaModalRef = ref(null);
const customModalRef = ref(null);
const aksesorisModalRef = ref(null);
const reorderModalRef = ref(null);
const accessModalRef = ref(null);

// Reorder & Access states
const tempOpsOrder = ref([]);
const draggedItemIndex = ref(null);
const tempAllowedEditors = ref([]);
const newEditorInput = ref("");
const systemUsersList = ref([]);
const loadingUsers = ref(false);

let modalInstances = {};

// Helper formatting
function formatNumber(num) {
  if (num === undefined || num === null) return "0";
  return num.toLocaleString("id-ID");
}

function formatDateTime(isoString) {
  if (!isoString) return "-";
  try {
    const d = new Date(isoString);
    return d.toLocaleString("id-ID", {
      day: "2-digit",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
  } catch (_) {
    return isoString;
  }
}

// Initial Loading
async function loadData() {
  loading.value = true;
  try {
    const res = await fetchLayananToko();

    let opsTopicsVal = res.opsTopics;
    if (!opsTopicsVal || !Array.isArray(opsTopicsVal) || opsTopicsVal.length === 0) {
      opsTopicsVal = DEFAULT_LAYANAN_TOKO.opsTopics || [];
    }

    data.value = {
      ongkosServis: res.ongkosServis || [],
      barangBisaServis: res.barangBisaServis || [],
      barangTidakBisaServis: res.barangTidakBisaServis || [],
      barangCustomServis: res.barangCustomServis || [],
      hargaAksesoris: res.hargaAksesoris || [],
      opsTopics: opsTopicsVal,
      opsSOP: res.opsSOP || "",
      allowedEditors: res.allowedEditors || []
    };

    meta.value.lastUpdated = res.lastUpdated || null;
    meta.value.updatedBy = res.updatedBy || "";
  } catch (err) {
    showError("Gagal Memuat Data", err.message);
  } finally {
    loading.value = false;
  }
}

// Open modals
function initModal(name, refEl) {
  if (!modalInstances[name] && refEl) {
    modalInstances[name] = new Modal(refEl);
  }
  return modalInstances[name];
}

function handleFileChange(event) {
  const file = event.target.files[0];
  if (!file) return;

  if (file.size > 3 * 1024 * 1024) {
    showError("File Terlalu Besar", "Ukuran foto maksimal adalah 3MB.");
    event.target.value = "";
    return;
  }

  fileToUpload.value = file;
  imagePreview.value = URL.createObjectURL(file);
}

function clearPhotoBisa() {
  formBisa.imageUrl = "";
  formBisa.imagePath = "";
  imagePreview.value = "";
  fileToUpload.value = null;
  if (fileInputBisa.value) {
    fileInputBisa.value.value = "";
  }
}

function clearPhotoTidakBisa() {
  formTidakBisa.imageUrl = "";
  formTidakBisa.imagePath = "";
  imagePreview.value = "";
  fileToUpload.value = null;
  if (fileInputTidakBisa.value) {
    fileInputTidakBisa.value.value = "";
  }
}

function showLargeImage(url) {
  if (!url) return;
  previewModalImageUrl.value = url;
  const el = document.getElementById("imagePreviewModal");
  if (el) {
    const modal = Modal.getOrCreateInstance(el);
    modal.show();
  }
}

// ── ONGKOS SERVIS ACTIONS ──────────────────────────────────────────────────
function openAddOngkosModal() {
  editingId.value = null;
  formOngkos.name = "";
  formOngkos.cost = 0;
  initModal("ongkos", ongkosModalRef.value).show();
}

function openEditOngkosModal(item) {
  editingId.value = item.id;
  formOngkos.name = item.name;
  formOngkos.cost = item.cost;
  initModal("ongkos", ongkosModalRef.value).show();
}

async function saveOngkos() {
  if (saving.value) return;
  saving.value = true;

  try {
    const list = [...data.value.ongkosServis];
    if (editingId.value) {
      const idx = list.findIndex(i => i.id === editingId.value);
      if (idx !== -1) {
        list[idx] = { id: editingId.value, ...formOngkos };
      }
    } else {
      list.push({ id: crypto.randomUUID(), ...formOngkos });
    }

    const payload = { ...data.value, ongkosServis: list };
    const updatedBy = auth.currentUser?.displayName || auth.currentUser?.email || "Supervisor";
    await saveLayananToko(payload, updatedBy);

    data.value.ongkosServis = list;
    initModal("ongkos", ongkosModalRef.value).hide();
    showSuccess("Tarif servis berhasil disimpan.");
    await loadData();
  } catch (err) {
    showError("Gagal Menyimpan", err.message);
  } finally {
    saving.value = false;
  }
}

async function deleteOngkosItem(id) {
  const conf = await confirmAlert({
    title: "Hapus Tarif?",
    text: "Apakah Anda yakin ingin menghapus estimasi tarif ini?",
    icon: "warning"
  });
  if (!conf.isConfirmed) return;

  try {
    const list = data.value.ongkosServis.filter(i => i.id !== id);
    const payload = { ...data.value, ongkosServis: list };
    const updatedBy = auth.currentUser?.displayName || auth.currentUser?.email || "Supervisor";
    await saveLayananToko(payload, updatedBy);

    data.value.ongkosServis = list;
    showSuccess("Tarif servis berhasil dihapus.");
    await loadData();
  } catch (err) {
    showError("Gagal Menghapus", err.message);
  }
}

// ── BARANG BISA SERVIS ACTIONS ──────────────────────────────────────────────
function openAddBisaModal() {
  editingId.value = null;
  fileToUpload.value = null;
  imagePreview.value = "";
  uploadProgress.value = 0;
  formBisa.name = "";
  formBisa.description = "";
  formBisa.cost = "";
  formBisa.imageUrl = "";
  formBisa.imagePath = "";
  formBisa.jenis = "";
  initModal("bisa", bisaModalRef.value).show();
}

function openEditBisaModal(item) {
  editingId.value = item.id;
  fileToUpload.value = null;
  imagePreview.value = "";
  uploadProgress.value = 0;
  formBisa.name = item.name;
  formBisa.description = item.description || "";
  formBisa.cost = item.cost;
  formBisa.imageUrl = item.imageUrl || "";
  formBisa.imagePath = item.imagePath || "";
  formBisa.jenis = item.jenis || "";
  initModal("bisa", bisaModalRef.value).show();
}

async function saveBisa() {
  if (saving.value) return;
  saving.value = true;

  try {
    let imageUrl = formBisa.imageUrl;
    let imagePath = formBisa.imagePath;

    // Upload image if a new one is selected
    if (fileToUpload.value) {
      // If editing and had old image, delete first
      if (imagePath) {
        await deleteLayananImage(imagePath);
      }
      const uploadRes = await uploadLayananImage(fileToUpload.value, "bisa_servis", (pct) => {
        uploadProgress.value = pct;
      });
      imageUrl = uploadRes.url;
      imagePath = uploadRes.path;
    }

    if (editingId.value) {
      const originalItem = data.value.barangBisaServis.find(i => i.id === editingId.value);
      if (originalItem && originalItem.imagePath && !imagePath && !fileToUpload.value) {
        // Photo was deleted completely and no new photo was selected
        try {
          await deleteLayananImage(originalItem.imagePath);
        } catch (e) {
          console.error("Gagal menghapus gambar lama dari storage:", e);
        }
      }
    }

    const list = [...data.value.barangBisaServis];
    const itemData = {
      name: formBisa.name,
      description: formBisa.description,
      cost: formBisa.cost,
      imageUrl,
      imagePath,
      jenis: formBisa.jenis
    };

    if (editingId.value) {
      const idx = list.findIndex(i => i.id === editingId.value);
      if (idx !== -1) {
        list[idx] = { id: editingId.value, ...itemData };
      }
    } else {
      list.push({ id: crypto.randomUUID(), ...itemData });
    }

    const payload = { ...data.value, barangBisaServis: list };
    const updatedBy = auth.currentUser?.displayName || auth.currentUser?.email || "Supervisor";
    await saveLayananToko(payload, updatedBy);

    data.value.barangBisaServis = list;
    initModal("bisa", bisaModalRef.value).hide();
    showSuccess("Informasi barang bisa servis berhasil disimpan.");
    await loadData();
  } catch (err) {
    showError("Gagal Menyimpan", err.message);
  } finally {
    saving.value = false;
    uploadProgress.value = 0;
  }
}

async function deleteBisaItem(item) {
  const conf = await confirmAlert({
    title: "Hapus Informasi?",
    text: "Apakah Anda yakin ingin menghapus data barang bisa servis ini?",
    icon: "warning"
  });
  if (!conf.isConfirmed) return;

  try {
    if (item.imagePath) {
      await deleteLayananImage(item.imagePath);
    }

    const list = data.value.barangBisaServis.filter(i => i.id !== item.id);
    const payload = { ...data.value, barangBisaServis: list };
    const updatedBy = auth.currentUser?.displayName || auth.currentUser?.email || "Supervisor";
    await saveLayananToko(payload, updatedBy);

    data.value.barangBisaServis = list;
    showSuccess("Informasi berhasil dihapus.");
    await loadData();
  } catch (err) {
    showError("Gagal Menghapus", err.message);
  }
}

// ── BARANG CUSTOM SERVIS ACTIONS ─────────────────────────────────────────────
function openAddCustomModal() {
  editingId.value = null;
  fileToUpload.value = null;
  imagePreview.value = "";
  uploadProgress.value = 0;
  formCustom.name = "";
  formCustom.description = "";
  formCustom.cost = "";
  formCustom.imageUrl = "";
  formCustom.imagePath = "";
  formCustom.jenis = "";
  initModal("custom", customModalRef.value).show();
}

function openEditCustomModal(item) {
  editingId.value = item.id;
  fileToUpload.value = null;
  imagePreview.value = "";
  uploadProgress.value = 0;
  formCustom.name = item.name;
  formCustom.description = item.description || "";
  formCustom.cost = item.cost;
  formCustom.imageUrl = item.imageUrl || "";
  formCustom.imagePath = item.imagePath || "";
  formCustom.jenis = item.jenis || "";
  initModal("custom", customModalRef.value).show();
}

async function saveCustom() {
  if (saving.value) return;
  saving.value = true;

  try {
    let imageUrl = formCustom.imageUrl;
    let imagePath = formCustom.imagePath;

    // Upload image if a new one is selected
    if (fileToUpload.value) {
      if (imagePath) {
        await deleteLayananImage(imagePath);
      }
      const uploadRes = await uploadLayananImage(fileToUpload.value, "custom_servis", (pct) => {
        uploadProgress.value = pct;
      });
      imageUrl = uploadRes.url;
      imagePath = uploadRes.path;
    }

    if (editingId.value) {
      const originalItem = data.value.barangCustomServis.find(i => i.id === editingId.value);
      if (originalItem && originalItem.imagePath && !imagePath && !fileToUpload.value) {
        try {
          await deleteLayananImage(originalItem.imagePath);
        } catch (e) {
          console.error("Gagal menghapus gambar lama dari storage:", e);
        }
      }
    }

    const list = [...(data.value.barangCustomServis || [])];
    const itemData = {
      name: formCustom.name,
      description: formCustom.description,
      cost: formCustom.cost,
      imageUrl,
      imagePath,
      jenis: formCustom.jenis
    };

    if (editingId.value) {
      const idx = list.findIndex(i => i.id === editingId.value);
      if (idx !== -1) {
        list[idx] = { id: editingId.value, ...itemData };
      }
    } else {
      list.push({ id: crypto.randomUUID(), ...itemData });
    }

    const payload = { ...data.value, barangCustomServis: list };
    const updatedBy = auth.currentUser?.displayName || auth.currentUser?.email || "Supervisor";
    await saveLayananToko(payload, updatedBy);

    data.value.barangCustomServis = list;
    initModal("custom", customModalRef.value).hide();
    showSuccess("Informasi barang custom servis berhasil disimpan.");
    await loadData();
  } catch (err) {
    showError("Gagal Menyimpan", err.message);
  } finally {
    saving.value = false;
    uploadProgress.value = 0;
  }
}

async function deleteCustomItem(item) {
  const conf = await confirmAlert({
    title: "Hapus Informasi?",
    text: "Apakah Anda yakin ingin menghapus data barang custom servis ini?",
    icon: "warning"
  });
  if (!conf.isConfirmed) return;

  try {
    if (item.imagePath) {
      await deleteLayananImage(item.imagePath);
    }

    const list = (data.value.barangCustomServis || []).filter(i => i.id !== item.id);
    const payload = { ...data.value, barangCustomServis: list };
    const updatedBy = auth.currentUser?.displayName || auth.currentUser?.email || "Supervisor";
    await saveLayananToko(payload, updatedBy);

    data.value.barangCustomServis = list;
    showSuccess("Informasi berhasil dihapus.");
    await loadData();
  } catch (err) {
    showError("Gagal Menghapus", err.message);
  }
}

function clearPhotoCustom() {
  formCustom.imageUrl = "";
  formCustom.imagePath = "";
  imagePreview.value = "";
  fileToUpload.value = null;
  if (fileInputCustom.value) {
    fileInputCustom.value.value = "";
  }
}

// ── BARANG TIDAK BISA SERVIS ACTIONS ─────────────────────────────────────────
function openAddTidakBisaModal() {
  editingId.value = null;
  fileToUpload.value = null;
  imagePreview.value = "";
  uploadProgress.value = 0;
  formTidakBisa.name = "";
  formTidakBisa.kadar = "";
  formTidakBisa.reason = "";
  formTidakBisa.imageUrl = "";
  formTidakBisa.imagePath = "";
  formTidakBisa.jenis = "";
  initModal("tidak_bisa", tidakBisaModalRef.value).show();
}

function openEditTidakBisaModal(item) {
  editingId.value = item.id;
  fileToUpload.value = null;
  imagePreview.value = "";
  uploadProgress.value = 0;
  formTidakBisa.name = item.name;
  formTidakBisa.kadar = item.kadar;
  formTidakBisa.reason = item.reason || "";
  formTidakBisa.imageUrl = item.imageUrl || "";
  formTidakBisa.imagePath = item.imagePath || "";
  formTidakBisa.jenis = item.jenis || "";
  initModal("tidak_bisa", tidakBisaModalRef.value).show();
}

async function saveTidakBisa() {
  if (saving.value) return;
  saving.value = true;

  try {
    let imageUrl = formTidakBisa.imageUrl;
    let imagePath = formTidakBisa.imagePath;

    // Upload image if a new one is selected
    if (fileToUpload.value) {
      if (imagePath) {
        await deleteLayananImage(imagePath);
      }
      const uploadRes = await uploadLayananImage(fileToUpload.value, "tidak_bisa_servis", (pct) => {
        uploadProgress.value = pct;
      });
      imageUrl = uploadRes.url;
      imagePath = uploadRes.path;
    }

    if (editingId.value) {
      const originalItem = data.value.barangTidakBisaServis.find(i => i.id === editingId.value);
      if (originalItem && originalItem.imagePath && !imagePath && !fileToUpload.value) {
        // Photo was deleted completely and no new photo was selected
        try {
          await deleteLayananImage(originalItem.imagePath);
        } catch (e) {
          console.error("Gagal menghapus gambar lama dari storage:", e);
        }
      }
    }

    const list = [...data.value.barangTidakBisaServis];
    const itemData = {
      name: formTidakBisa.name,
      kadar: formTidakBisa.kadar,
      reason: formTidakBisa.reason,
      imageUrl,
      imagePath,
      jenis: formTidakBisa.jenis
    };

    if (editingId.value) {
      const idx = list.findIndex(i => i.id === editingId.value);
      if (idx !== -1) {
        list[idx] = { id: editingId.value, ...itemData };
      }
    } else {
      list.push({ id: crypto.randomUUID(), ...itemData });
    }

    const payload = { ...data.value, barangTidakBisaServis: list };
    const updatedBy = auth.currentUser?.displayName || auth.currentUser?.email || "Supervisor";
    await saveLayananToko(payload, updatedBy);

    data.value.barangTidakBisaServis = list;
    initModal("tidak_bisa", tidakBisaModalRef.value).hide();
    showSuccess("Informasi barang tidak bisa servis berhasil disimpan.");
    await loadData();
  } catch (err) {
    showError("Gagal Menyimpan", err.message);
  } finally {
    saving.value = false;
    uploadProgress.value = 0;
  }
}

async function deleteTidakBisaItem(item) {
  const conf = await confirmAlert({
    title: "Hapus Informasi?",
    text: "Apakah Anda yakin ingin menghapus data barang tidak bisa servis ini?",
    icon: "warning"
  });
  if (!conf.isConfirmed) return;

  try {
    if (item.imagePath) {
      await deleteLayananImage(item.imagePath);
    }

    const list = data.value.barangTidakBisaServis.filter(i => i.id !== item.id);
    const payload = { ...data.value, barangTidakBisaServis: list };
    const updatedBy = auth.currentUser?.displayName || auth.currentUser?.email || "Supervisor";
    await saveLayananToko(payload, updatedBy);

    data.value.barangTidakBisaServis = list;
    showSuccess("Informasi berhasil dihapus.");
    await loadData();
  } catch (err) {
    showError("Gagal Menghapus", err.message);
  }
}

// ── HARGA AKSESORIS ACTIONS ─────────────────────────────────────────────────
function openAddAksesorisModal() {
  editingId.value = null;
  formAksesoris.name = "";
  formAksesoris.pricePerGram = 0;
  formAksesoris.notes = "";
  initModal("aksesoris", aksesorisModalRef.value).show();
}

function openEditAksesorisModal(item) {
  editingId.value = item.id;
  formAksesoris.name = item.name;
  formAksesoris.pricePerGram = item.pricePerGram;
  formAksesoris.notes = item.notes || "";
  initModal("aksesoris", aksesorisModalRef.value).show();
}

async function saveAksesoris() {
  if (saving.value) return;
  saving.value = true;

  try {
    const list = [...data.value.hargaAksesoris];
    if (editingId.value) {
      const idx = list.findIndex(i => i.id === editingId.value);
      if (idx !== -1) {
        list[idx] = { id: editingId.value, ...formAksesoris };
      }
    } else {
      list.push({ id: crypto.randomUUID(), ...formAksesoris });
    }

    const payload = { ...data.value, hargaAksesoris: list };
    const updatedBy = auth.currentUser?.displayName || auth.currentUser?.email || "Supervisor";
    await saveLayananToko(payload, updatedBy);

    data.value.hargaAksesoris = list;
    initModal("aksesoris", aksesorisModalRef.value).hide();
    showSuccess("Data aksesoris berhasil disimpan.");
    await loadData();
  } catch (err) {
    showError("Gagal Menyimpan", err.message);
  } finally {
    saving.value = false;
  }
}

async function deleteAksesorisItem(id) {
  const conf = await confirmAlert({
    title: "Hapus Aksesoris?",
    text: "Apakah Anda yakin ingin menghapus data aksesoris ini?",
    icon: "warning"
  });
  if (!conf.isConfirmed) return;

  try {
    const list = data.value.hargaAksesoris.filter(i => i.id !== id);
    const payload = { ...data.value, hargaAksesoris: list };
    const updatedBy = auth.currentUser?.displayName || auth.currentUser?.email || "Supervisor";
    await saveLayananToko(payload, updatedBy);

    data.value.hargaAksesoris = list;
    showSuccess("Aksesoris berhasil dihapus.");
    await loadData();
  } catch (err) {
    showError("Gagal Menghapus", err.message);
  }
}

// ── INFORMASI OPERASIONAL (TOPIC) ACTIONS ──────────────────────────────────
function openAddTopicModal() {
  editingTopicId.value = null;
  formTopic.id = "";
  formTopic.title = "";
  formTopic.icon = "bi-journal-check";
  formTopic.color = "gold";
  formTopic.content = "";
  formTopic.points = [];
  initModal("topic", topicModalRef.value).show();
}

function openEditTopicModal(topic) {
  editingTopicId.value = topic.id;
  formTopic.id = topic.id;
  formTopic.title = topic.title || "";
  formTopic.icon = topic.icon || "bi-journal-check";
  formTopic.color = topic.color || "gold";
  formTopic.content = topic.content || "";
  formTopic.points = JSON.parse(JSON.stringify(topic.points || []));
  initModal("topic", topicModalRef.value).show();
}

function addNewPointToTopic() {
  if (!formTopic.points) formTopic.points = [];
  const nextNum = formTopic.points.length + 1;
  formTopic.points.push({
    id: "p_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
    number: String(nextNum),
    text: "",
    images: []
  });
}

function removePointFromTopic(pointIndex) {
  formTopic.points.splice(pointIndex, 1);
}

async function handlePointImageUpload(pointIndex, event) {
  const files = Array.from(event.target.files || []);
  if (!files.length) return;

  const point = formTopic.points[pointIndex];
  if (!point) return;
  if (!point.images) point.images = [];

  const pointKey = point.id || `point_${pointIndex}`;
  pointUploadProgress[pointKey] = 1;

  try {
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file.size > 10 * 1024 * 1024) {
        showError("File Terlalu Besar", `Foto "${file.name}" melebihi batas 10MB.`);
        continue;
      }

      const uploadRes = await uploadLayananImage(file, "ops_contoh", (pct) => {
        pointUploadProgress[pointKey] = Math.round(((i + pct / 100) / files.length) * 100);
      });

      const cleanFileName = file.name.replace(/\.[^/.]+$/, "").replace(/[_-]/g, " ");
      point.images.push({
        url: uploadRes.url,
        path: uploadRes.path,
        caption: cleanFileName
      });
    }
    showSuccess("Foto contoh berhasil diunggah.");
  } catch (err) {
    console.error("Gagal upload foto contoh poin:", err);
    showError("Upload Gagal", err.message || "Gagal mengunggah foto contoh.");
  } finally {
    pointUploadProgress[pointKey] = 0;
    event.target.value = "";
  }
}

function removePointImage(pointIndex, imageIndex) {
  const point = formTopic.points[pointIndex];
  if (point && point.images) {
    point.images.splice(imageIndex, 1);
  }
}

// Gallery Lightbox Controls
function openGallery(topic, point, startIndex = 0) {
  if (!point || !point.images || point.images.length === 0) return;
  galleryState.activeTopic = topic;
  galleryState.activePoint = point;
  galleryState.activeImageIndex = Math.min(startIndex, point.images.length - 1);
  galleryState.isOpen = true;
  document.body.style.overflow = "hidden";
}

function closeGallery() {
  galleryState.isOpen = false;
  galleryState.activeTopic = null;
  galleryState.activePoint = null;
  galleryState.activeImageIndex = 0;
  document.body.style.overflow = "";
}

function prevGalleryImage() {
  if (!currentGalleryImages.value.length) return;
  if (galleryState.activeImageIndex > 0) {
    galleryState.activeImageIndex--;
  } else {
    galleryState.activeImageIndex = currentGalleryImages.value.length - 1;
  }
}

function nextGalleryImage() {
  if (!currentGalleryImages.value.length) return;
  if (galleryState.activeImageIndex < currentGalleryImages.value.length - 1) {
    galleryState.activeImageIndex++;
  } else {
    galleryState.activeImageIndex = 0;
  }
}

function handleGalleryKeydown(e) {
  if (!galleryState.isOpen) return;
  if (e.key === "Escape") {
    closeGallery();
  } else if (e.key === "ArrowLeft") {
    prevGalleryImage();
  } else if (e.key === "ArrowRight") {
    nextGalleryImage();
  }
}

function formatBold(text) {
  if (!text) return "";
  return text.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
}

async function saveTopic() {
  if (saving.value) return;
  saving.value = true;

  try {
    const list = [...(data.value.opsTopics || [])];
    const cleanedPoints = (formTopic.points || []).map((pt, idx) => ({
      id: pt.id || "p_" + Date.now() + "_" + idx,
      number: pt.number ? String(pt.number).trim() : String(idx + 1),
      text: pt.text ? pt.text.trim() : "",
      images: (pt.images || []).map(img => ({
        url: img.url || "",
        path: img.path || "",
        caption: img.caption ? img.caption.trim() : ""
      }))
    })).filter(pt => pt.text || (pt.images && pt.images.length > 0));

    const itemData = {
      title: formTopic.title.trim(),
      icon: formTopic.icon || "bi-journal-check",
      color: formTopic.color || "gold",
      content: formTopic.content ? formTopic.content.trim() : "",
      points: cleanedPoints
    };

    if (editingTopicId.value) {
      const idx = list.findIndex(t => t.id === editingTopicId.value);
      if (idx !== -1) {
        list[idx] = { id: editingTopicId.value, ...itemData };
      }
    } else {
      list.push({ id: "ops_" + crypto.randomUUID().slice(0, 8), ...itemData });
    }

    const payload = { ...data.value, opsTopics: list };
    const updatedBy = auth.currentUser?.displayName || auth.currentUser?.email || "Supervisor";
    await saveLayananToko(payload, updatedBy);

    data.value.opsTopics = list;
    initModal("topic", topicModalRef.value).hide();
    showSuccess("Topik operasional berhasil disimpan.");
    await loadData();
  } catch (err) {
    showError("Gagal Menyimpan", err.message);
  } finally {
    saving.value = false;
  }
}

async function deleteTopicItem(topic) {
  const conf = await confirmAlert({
    title: "Hapus Topik?",
    text: `Apakah Anda yakin ingin menghapus topik "${topic.title}"?`,
    icon: "warning"
  });
  if (!conf.isConfirmed) return;

  try {
    const list = (data.value.opsTopics || []).filter(t => t.id !== topic.id);
    const payload = { ...data.value, opsTopics: list };
    const updatedBy = auth.currentUser?.displayName || auth.currentUser?.email || "Supervisor";
    await saveLayananToko(payload, updatedBy);

    data.value.opsTopics = list;
    showSuccess("Topik operasional berhasil dihapus.");
    await loadData();
  } catch (err) {
    showError("Gagal Menghapus", err.message);
  }
}

// ── REORDER & POSITION ACTIONS ─────────────────────────────────────────────
async function moveTopicInList(topicId, direction) {
  const list = [...(data.value.opsTopics || [])];
  const idx = list.findIndex(t => t.id === topicId);
  if (idx === -1) return;
  const targetIdx = direction === "up" ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= list.length) return;

  const [item] = list.splice(idx, 1);
  list.splice(targetIdx, 0, item);

  data.value.opsTopics = list;
  try {
    const payload = { ...data.value, opsTopics: list };
    const updatedBy = auth.currentUser?.displayName || auth.currentUser?.email || "Supervisor";
    await saveLayananToko(payload, updatedBy);
    showSuccess("Urutan topik berhasil diperbarui.");
  } catch (err) {
    showError("Gagal Memperbarui Urutan", err.message);
    await loadData();
  }
}

function openReorderOpsModal() {
  tempOpsOrder.value = JSON.parse(JSON.stringify(data.value.opsTopics || []));
  initModal("reorderOps", reorderModalRef.value).show();
}

function moveTempTopicUp(index) {
  if (index <= 0) return;
  const list = [...tempOpsOrder.value];
  const [item] = list.splice(index, 1);
  list.splice(index - 1, 0, item);
  tempOpsOrder.value = list;
}

function moveTempTopicDown(index) {
  if (index >= tempOpsOrder.value.length - 1) return;
  const list = [...tempOpsOrder.value];
  const [item] = list.splice(index, 1);
  list.splice(index + 1, 0, item);
  tempOpsOrder.value = list;
}

function onTopicDragStart(index, event) {
  draggedItemIndex.value = index;
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(index));
  }
}

function onTopicDragOver(index, event) {
  event.preventDefault();
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = "move";
  }
}

function onTopicDrop(index) {
  if (draggedItemIndex.value === null || draggedItemIndex.value === index) {
    draggedItemIndex.value = null;
    return;
  }
  const list = [...tempOpsOrder.value];
  const [item] = list.splice(draggedItemIndex.value, 1);
  list.splice(index, 0, item);
  tempOpsOrder.value = list;
  draggedItemIndex.value = null;
}

async function saveReorderedOps() {
  if (saving.value) return;
  saving.value = true;
  try {
    const list = [...tempOpsOrder.value];
    const payload = { ...data.value, opsTopics: list };
    const updatedBy = auth.currentUser?.displayName || auth.currentUser?.email || "Supervisor";
    await saveLayananToko(payload, updatedBy);

    data.value.opsTopics = list;
    initModal("reorderOps", reorderModalRef.value).hide();
    showSuccess("Urutan susunan topik berhasil disimpan.");
  } catch (err) {
    showError("Gagal Menyimpan Urutan", err.message);
  } finally {
    saving.value = false;
  }
}

// ── ACCESS CONTROL SETTINGS (SUPERVISOR) ───────────────────────────────────
async function openAccessModal() {
  tempAllowedEditors.value = [...(data.value.allowedEditors || [])];
  newEditorInput.value = "";
  initModal("access", accessModalRef.value).show();
  fetchSystemUsers();
}

async function fetchSystemUsers() {
  loadingUsers.value = true;
  try {
    const snap = await getDocs(collection(db, "users"));
    const users = [];
    snap.forEach(docSnap => {
      const u = docSnap.data();
      const email = u.email || "";
      const username = u.username || docSnap.id;
      const role = u.role || "staff";
      const name = u.displayName || u.nama || username;
      if (email || username) {
        users.push({ email, username, role, name });
      }
    });
    systemUsersList.value = users;
  } catch (e) {
    console.warn("Tidak dapat memuat daftar pengguna otomatis:", e);
  } finally {
    loadingUsers.value = false;
  }
}

function addAllowedEditor(val) {
  const target = (val || newEditorInput.value).trim();
  if (!target) return;
  if (!tempAllowedEditors.value.some(e => e.toLowerCase() === target.toLowerCase())) {
    tempAllowedEditors.value.push(target);
  }
  newEditorInput.value = "";
}

function removeAllowedEditor(index) {
  tempAllowedEditors.value.splice(index, 1);
}

async function saveAllowedEditors() {
  if (saving.value) return;
  saving.value = true;
  try {
    const list = [...tempAllowedEditors.value];
    const payload = { ...data.value, allowedEditors: list };
    const updatedBy = auth.currentUser?.displayName || auth.currentUser?.email || "Supervisor";
    await saveLayananToko(payload, updatedBy);

    data.value.allowedEditors = list;
    initModal("access", accessModalRef.value).hide();
    showSuccess("Pengaturan hak akses edit berhasil disimpan.");
  } catch (err) {
    showError("Gagal Menyimpan Hak Akses", err.message);
  } finally {
    saving.value = false;
  }
}

// ── TOOLBAR FORMATTING HELPERS (CURSOR INSERTION) ──────────────────────────
function insertTextAtCursor(before, after = "") {
  const el = topicTextareaRef.value;
  if (!el) {
    formTopic.content = (formTopic.content || "") + before + after;
    return;
  }
  const start = el.selectionStart || 0;
  const end = el.selectionEnd || 0;
  const text = formTopic.content || "";
  const selection = text.substring(start, end);
  const replacement = before + selection + after;
  formTopic.content = text.substring(0, start) + replacement + text.substring(end);
  
  setTimeout(() => {
    el.focus();
    const newPos = start + before.length + (selection ? selection.length : 0);
    el.setSelectionRange(newPos, newPos);
  }, 50);
}

function insertBulletToTopic() {
  insertTextAtCursor("* ");
}

function insertSubpointToTopic() {
  insertTextAtCursor("   * ");
}

function insertNumberedToTopic() {
  insertTextAtCursor("1. ");
}

function insertLetteredToTopic() {
  insertTextAtCursor("   a). ");
}

function insertBoldToTopic() {
  insertTextAtCursor("**", "**");
}

function insertCheckToTopic() {
  insertTextAtCursor("✔ ");
}

// ── RENDER & PARSING HELPERS ───────────────────────────────────────────────
function renderTopicContent(content, query = "") {
  if (!content) return '<p class="text-muted small mb-0">Belum ada konten.</p>';
  const parsed = parseInnerMarkdown(content);
  return highlightText(parsed, query);
}

// Helper to highlight matching search query in HTML content safely
function highlightText(html, query) {
  if (!html || !query || !query.trim()) return html;
  
  const q = query.trim().replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
  const regex = new RegExp(`(${q})`, 'gi');
  const parts = html.split(/(<[^>]+>)/);
  
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] && !parts[i].startsWith('<')) {
      parts[i] = parts[i].replace(regex, '<mark style="background-color: #ffd54f; color: #000; padding: 1px 4px; border-radius: 4px; font-weight: bold;">$1</mark>');
    }
  }
  
  return parts.join('');
}

// Inner markdown parsing helper
function parseInnerMarkdown(text) {
  const lines = text.split(/\r?\n/);
  let inTable = false;
  let tableHeader = true;
  let tableHTML = "";
  const processedLines = [];
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    
    // Check if line is a table row
    if (trimmed.startsWith("|") || (trimmed.includes("|") && !trimmed.startsWith("http") && !trimmed.includes("class="))) {
      if (!inTable) {
        inTable = true;
        tableHeader = true;
        tableHTML = '<div class="table-responsive my-3 shadow-sm border rounded"><table class="table table-hover table-striped align-middle mb-0"><thead class="table-dark">';
      }
      
      const cells = trimmed.split("|").map(c => c.trim()).filter((c, idx, arr) => {
        if (idx === 0 && c === "") return false;
        if (idx === arr.length - 1 && c === "") return false;
        return true;
      });
      
      if (cells.every(c => /^:-{1,}:*|:-{1,}|-{1,}:*|-{1,}$/.test(c))) {
        if (tableHeader) {
          tableHTML += '</thead><tbody>';
          tableHeader = false;
        }
        continue;
      }
      
      tableHTML += '<tr>';
      cells.forEach(cell => {
        const cleanCell = cell.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
        if (tableHeader) {
          tableHTML += `<th class="fw-bold px-3 py-2" style="font-size: 0.82rem;">${cleanCell}</th>`;
        } else {
          tableHTML += `<td class="px-3 py-2 text-secondary font-monospace" style="font-size: 0.8rem;">${cleanCell}</td>`;
        }
      });
      tableHTML += '</tr>';
      
      const nextLine = lines[i + 1] ? lines[i + 1].trim() : "";
      if (!nextLine.includes("|")) {
        inTable = false;
        if (tableHeader) {
          tableHTML += '</thead>';
        }
        tableHTML += '</tbody></table></div>';
        processedLines.push(tableHTML);
        tableHTML = "";
      }
      continue;
    }
    
    // Bullets
    if (trimmed.startsWith("●") || trimmed.startsWith("○") || trimmed.startsWith("-") || trimmed.startsWith("*") || trimmed.startsWith("✔") || trimmed.startsWith("✅")) {
      const char = trimmed[0];
      const content = trimmed.slice(1).trim().replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
      let icon = "bi-dot";
      let colorClass = "text-gold";
      const isIndented = line.startsWith("  ") || line.startsWith("\t");
      const paddingClass = isIndented ? "ps-4" : "ps-2";
      
      if (char === "✔" || char === "✅") {
        icon = "bi-check-circle-fill";
        colorClass = "text-success";
      } else if (char === "○" || isIndented) {
        icon = "bi-circle-fill small-circle";
        colorClass = "text-muted";
      } else if (char === "●") {
        icon = "bi-patch-check-fill";
      } else {
        icon = "bi-arrow-right-short";
      }
      
      processedLines.push(`<div class="d-flex align-items-start gap-2 my-2 ${paddingClass}">
        <i class="bi ${icon} mt-1 fs-7 ${colorClass}"></i>
        <span class="flex-grow-1 text-dark-emphasis">${content}</span>
      </div>`);
      continue;
    }
    
    // Numbered lists
    const numListMatch = trimmed.match(/^(\d+|[a-zA-Z])\.\s+(.*)$/);
    if (numListMatch) {
      const num = numListMatch[1];
      const content = numListMatch[2].replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
      const isIndented = line.startsWith("  ") || line.startsWith("\t");
      const paddingClass = isIndented ? "ps-4" : "";
      processedLines.push(`<div class="d-flex align-items-start gap-2 my-2 ${paddingClass}">
        <span class="badge bg-gold-gradient rounded-pill mt-1" style="font-size: 0.72rem; min-width: 1.6rem; text-shadow: 0 1px 1px rgba(0,0,0,0.1);">${num}</span>
        <span class="flex-grow-1 text-dark-emphasis">${content}</span>
      </div>`);
      continue;
    }
    
    if (trimmed === "") {
      processedLines.push('<div class="py-1"></div>');
      continue;
    }
    
    const parsedLine = line.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
    processedLines.push(`<p class="mb-2 text-dark-emphasis text-justify leading-relaxed">${parsedLine}</p>`);
  }
  
  return processedLines.join("\n");
}

onMounted(() => {
  loadData();
  document.addEventListener("click", handleDocumentClick);
  window.addEventListener("keydown", handleGalleryKeydown);
});

onUnmounted(() => {
  document.removeEventListener("click", handleDocumentClick);
  window.removeEventListener("keydown", handleGalleryKeydown);
  document.body.style.overflow = "";
});
</script>

<style scoped>
/* Theme colors */
.text-gold {
  color: #aa7c11;
}

.btn-gold {
  color: #fff;
  background: linear-gradient(135deg, #d4af37 0%, #aa7c11 100%);
  border: none;
  transition: all 0.25s ease;
  font-weight: 600;
  box-shadow: 0 4px 10px rgba(170, 124, 17, 0.2);
}

.btn-gold:hover:not(:disabled) {
  background: linear-gradient(135deg, #e5c158 0%, #c09224 100%);
  color: #fff;
  transform: translateY(-1px);
  box-shadow: 0 6px 15px rgba(170, 124, 17, 0.3);
}

.bg-gold-light {
  background-color: rgba(212, 175, 55, 0.12);
}

/* Tabs */
.tab-btn {
  border: 1px solid transparent;
  background-color: transparent;
  border-radius: 10px;
  font-size: 0.92rem;
}

.active-tab {
  background-color: #fff !important;
  color: #aa7c11 !important;
  border: 1px solid #e9ecef !important;
  border-bottom: 3px solid #aa7c11 !important;
}

.hover-bg:hover {
  background-color: rgba(170, 124, 17, 0.06);
  color: #aa7c11 !important;
}

.transition-all {
  transition: all 0.25s ease-in-out !important;
}

/* Soft Select styling */
.soft-select {
  font-size: 0.85rem;
  font-weight: 500;
  color: #495057;
  background-color: #f8f9fa;
  border: 1px solid #e9ecef;
  border-radius: 8px;
  transition: border-color 0.15s ease-in-out, box-shadow 0.15s ease-in-out, background-color 0.15s ease-in-out;
  cursor: pointer;
}

.soft-select:hover {
  background-color: #f1f3f5;
  border-color: rgba(170, 124, 17, 0.25);
}

.soft-select:focus {
  border-color: rgba(170, 124, 17, 0.5) !important;
  outline: 0;
  box-shadow: 0 0 0 0.25rem rgba(170, 124, 17, 0.15) !important;
  background-color: #ffffff;
}

/* Cards & Grid styling */
.service-cost-card {
  border: 1px solid #f0f0f0;
  background-color: #ffffff;
}

.service-name {
  font-size: 0.85rem;
  font-weight: 600;
  color: #212529;
}

.service-cost {
  font-size: 1.05rem;
  font-weight: 800;
  color: #aa7c11;
}

.service-icon-bg {
  width: 40px;
  height: 40px;
  background-color: rgba(212, 175, 55, 0.1);
  border: 1px solid rgba(212, 175, 55, 0.2);
}

.repair-card {
  background-color: #ffffff;
  border: 1px solid rgba(0, 0, 0, 0.04);
}

.repair-image-wrapper {
  height: 180px;
  position: relative;
  overflow: hidden;
  background-color: #fcfbfa;
  border-bottom: 1px solid rgba(0, 0, 0, 0.05);
}

.repair-image {
  object-fit: cover;
  transition: transform 0.5s ease;
}

.interactive-card:hover .repair-image {
  transform: scale(1.05);
}

.interactive-card {
  transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1) !important;
}

.interactive-card:hover {
  transform: translateY(-5px) !important;
  box-shadow: 0 15px 30px rgba(170, 124, 17, 0.08) !important;
  border-color: rgba(170, 124, 17, 0.3) !important;
}

/* Overlay Glass */
.bg-dark-glass {
  background: rgba(0, 0, 0, 0.6);
  color: #fff;
  backdrop-filter: blur(4px);
}

.image-overlay-badge {
  font-size: 0.68rem !important;
  font-weight: 600 !important;
  padding: 0.2rem 0.4rem !important;
  border-radius: 4px !important;
  max-width: 44%;
  text-overflow: ellipsis;
  overflow: hidden;
  white-space: nowrap;
}

/* Icons */
.aks-icon-circle {
  width: 34px;
  height: 34px;
  flex-shrink: 0;
}

/* Accessories table styling */
.custom-accessories-table th {
  border-bottom: 2px solid #eaeaea;
  font-size: 0.78rem;
  letter-spacing: 0.5px;
}

.custom-accessories-table tr:hover {
  background-color: rgba(170, 124, 17, 0.02);
}

/* Upload Preview */
.upload-preview {
  border: 1px dashed #ced4da !important;
  border-radius: 8px;
}

/* Animations */
.tab-fade-enter-active,
.tab-fade-leave-active {
  transition: opacity 0.22s ease, transform 0.22s ease;
}

.tab-fade-enter-from {
  opacity: 0;
  transform: translateY(8px);
}

.tab-fade-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}

.badge-role-info {
  background-color: #f8f9fa;
  border: 1px solid #e9ecef;
}

.top-3 {
  top: 1rem;
}
.start-3 {
  left: 1rem;
}
.bottom-3 {
  bottom: 1rem;
}

.progress-bar.bg-gold {
  background: linear-gradient(135deg, #d4af37 0%, #aa7c11 100%);
}

/* Custom Premium Dropdown Styling */
.custom-dropdown-menu {
  background-color: #ffffff;
  border: 1px solid rgba(0, 0, 0, 0.08) !important;
  border-radius: 12px;
  min-width: 140px;
  width: 100%;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.08) !important;
  top: 100%;
  left: 0;
  transform: translateY(4px);
  padding: 6px 0;
  max-height: 250px;
  overflow-y: auto;
}

.dropdown-item-custom {
  font-size: 0.85rem;
  color: #495057;
  padding: 8px 16px;
  transition: all 0.15s ease;
  cursor: pointer;
  border-radius: 6px;
  margin: 2px 6px;
}

.dropdown-item-custom:hover {
  background-color: rgba(170, 124, 17, 0.06);
  color: #aa7c11;
}

.dropdown-item-custom.active {
  background: linear-gradient(135deg, #d4af37 0%, #aa7c11 100%);
  color: #ffffff !important;
  font-weight: 600;
}

.rotate-180 {
  transform: rotate(180deg);
}

.transition-transform {
  transition: transform 0.2s ease;
}

/* Dropdown Animation */
.dropdown-fade-enter-active,
.dropdown-fade-leave-active {
  transition: opacity 0.15s ease, transform 0.15s ease;
}

.dropdown-fade-enter-from,
.dropdown-fade-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
/* Custom Premium Pagination Styling */
:deep(.pagination .page-item.active .page-link) {
  background: linear-gradient(135deg, #d4af37 0%, #aa7c11 100%) !important;
  border-color: #aa7c11 !important;
  color: #fff !important;
  font-weight: bold;
}
:deep(.pagination .page-link) {
  color: #aa7c11;
  border-color: #e9ecef;
  box-shadow: none !important;
  transition: all 0.2s ease;
}
:deep(.pagination .page-link:hover) {
  background-color: rgba(170, 124, 17, 0.08);
  border-color: #aa7c11;
  color: #aa7c11;
}
:deep(.pagination .page-item.disabled .page-link) {
  color: #6c757d;
  background-color: #f8f9fa;
  border-color: #e9ecef;
}

.search-input-custom:focus {
  outline: none !important;
  box-shadow: none !important;
  border-color: #aa7c11 !important;
}

/* Scrollable tabs on mobile */
.tabs-scrollable {
  display: flex;
  gap: 0.5rem;
  overflow-x: auto;
  white-space: nowrap;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none; /* Firefox */
  padding-bottom: 2px;
}
.tabs-scrollable::-webkit-scrollbar {
  display: none; /* Chrome/Safari */
}

/* Mobile repair cards */
.repair-card-mobile {
  background-color: #ffffff;
  border: 1px solid rgba(0, 0, 0, 0.04);
  transition: all 0.25s ease;
}
.repair-card-mobile:hover {
  border-color: rgba(170, 124, 17, 0.2) !important;
}
.repair-image-wrapper-mobile {
  background-color: #fcfbfa;
  border: 1px solid rgba(0, 0, 0, 0.05);
}
.text-truncate-2 {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bg-secondary-glass {
  background: rgba(108, 117, 125, 0.12);
  color: #5a6268;
}

@media (max-width: 575.98px) {
  /* Header spacing */
  .page-header {
    flex-direction: column;
    align-items: flex-start !important;
    gap: 0.75rem !important;
  }
  .badge-role-info {
    align-self: flex-start;
  }
  .page-title {
    font-size: 1.4rem !important;
  }

  /* Ongkos card size reduction */
  .service-cost-card {
    padding: 0.75rem !important;
  }
  .service-name {
    font-size: 0.78rem !important;
  }
  .service-cost {
    font-size: 0.92rem !important;
  }
  .service-icon-bg {
    width: 32px !important;
    height: 32px !important;
  }
  
  /* Main Container Card body padding */
  .card-body.p-4 {
    padding: 1.25rem !important;
  }
  
  /* Tabs padding */
  .tab-btn {
    padding: 0.5rem 1rem !important;
    font-size: 0.85rem !important;
  }
  
  /* Mobile-only full-width buttons */
  .btn-add-responsive {
    width: 100% !important;
    justify-content: center !important;
  }
}

/* SOP Block Cards & Highlight styles */
:deep(.interactive-card) {
  transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1) !important;
  border: 1px solid rgba(0, 0, 0, 0.05) !important;
}

:deep(.interactive-card:hover) {
  transform: translateY(-5px) !important;
  box-shadow: 0 15px 30px rgba(170, 124, 17, 0.08) !important;
  border-color: rgba(170, 124, 17, 0.3) !important;
}

.bg-gold-gradient,
:deep(.bg-gold-gradient) {
  background: linear-gradient(135deg, #d4af37 0%, #aa7c11 100%) !important;
  color: #fff !important;
}

:deep(.sop-icon-circle) {
  background-color: rgba(170, 124, 17, 0.05) !important;
  border: 1px solid rgba(170, 124, 17, 0.1);
}

:deep(.small-circle) {
  font-size: 0.45rem !important;
}

:deep(p.leading-relaxed) {
  line-height: 1.75;
}

.search-input-container {
  max-width: 250px;
}

.toolbar-container {
  background-color: #f8f9fa;
}

.btn-white {
  background-color: #ffffff;
  color: #333333;
  transition: all 0.15s ease-in-out;
}

.btn-white:hover {
  background-color: #f1f3f5;
  border-color: #aa7c11 !important;
  color: #aa7c11;
}

.shadow-xs {
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
}

.cursor-grab {
  cursor: grab;
}
.cursor-grab:active {
  cursor: grabbing;
}

.reorder-item {
  user-select: none;
}
.reorder-item:hover {
  border-color: rgba(170, 124, 17, 0.3) !important;
  background-color: #fdfdfd !important;
}
.border-gold {
  border-color: #d4af37 !important;
}

/* ── STYLISH POINT ITEM & BUTTON ─────────────────────────────────────────── */
.point-item-card {
  background-color: #ffffff;
  border: 1px solid rgba(0, 0, 0, 0.06);
  transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
}
.point-item-card:hover {
  border-color: rgba(212, 175, 55, 0.45) !important;
  box-shadow: 0 4px 16px rgba(170, 124, 17, 0.08);
  transform: translateY(-1px);
}

.btn-contoh-barang {
  background: linear-gradient(135deg, rgba(212, 175, 55, 0.08) 0%, rgba(170, 124, 17, 0.16) 100%);
  border: 1px solid rgba(212, 175, 55, 0.4);
  color: #2d3748;
  font-weight: 600;
  transition: all 0.25s ease;
  backdrop-filter: blur(4px);
}
.btn-contoh-barang:hover {
  background: linear-gradient(135deg, #ffeba8 0%, #fcd270 100%);
  border-color: #aa7c11;
  color: #0f0f0f !important;
  transform: translateY(-1.5px);
  box-shadow: 0 4px 14px rgba(170, 124, 17, 0.35);
}
.btn-contoh-barang:hover .text-gold {
  color: #151515 !important;
}
.btn-contoh-barang:hover .badge {
  background: rgba(255, 255, 255, 0.25) !important;
  color: #1a1a1a !important;
}

.point-img-card {
  background: #ffffff;
  transition: all 0.2s ease;
}
.point-img-card:hover {
  border-color: #d4af37 !important;
  box-shadow: 0 2px 8px rgba(170, 124, 17, 0.15);
}

/* ── STYLISH GALLERY LIGHTBOX MODAL (NON-BOOTSTRAP LUXURY) ─────────────────── */
.stylish-lightbox-overlay {
  position: fixed;
  inset: 0;
  z-index: 2050;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(8, 12, 20, 0.9);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  padding: 1.5rem;
}

.stylish-lightbox-container {
  background: linear-gradient(180deg, #182030 0%, #0d121c 100%);
  border: 1px solid rgba(212, 175, 55, 0.38);
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.9), 0 0 50px rgba(212, 175, 55, 0.18);
  border-radius: 22px;
  width: 95vw;
  max-width: 1200px;
  height: 92vh;
  max-height: 92vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
  animation: lightboxPop 0.3s cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes lightboxPop {
  0% {
    opacity: 0;
    transform: scale(0.95) translateY(12px);
  }
  100% {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

.stylish-lightbox-header {
  padding: 1rem 1.5rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: rgba(255, 255, 255, 0.02);
  flex-shrink: 0;
}

.stylish-badge-glow {
  background: rgba(212, 175, 55, 0.15);
  border: 1px solid rgba(212, 175, 55, 0.45);
  color: #fce38a;
  padding: 0.3rem 0.85rem;
  border-radius: 9999px;
  font-weight: 700;
  font-size: 0.82rem;
  display: flex;
  align-items: center;
  gap: 0.4rem;
  box-shadow: 0 0 14px rgba(212, 175, 55, 0.25);
}

.stylish-header-title {
  color: #ffffff;
  font-weight: 700;
  font-size: 1.05rem;
  letter-spacing: 0.01em;
}

.stylish-counter {
  background: rgba(255, 255, 255, 0.08);
  padding: 0.25rem 0.8rem;
  border-radius: 9999px;
  font-size: 0.85rem;
  font-family: monospace;
  color: #e2e8f0;
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.stylish-btn-close {
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.15);
  color: #e2e8f0;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.2s ease;
  font-size: 0.95rem;
}
.stylish-btn-close:hover {
  background: rgba(239, 68, 68, 0.85);
  border-color: rgba(239, 68, 68, 1);
  color: #ffffff;
  transform: rotate(90deg) scale(1.08);
}

.stylish-lightbox-desc {
  padding: 0.75rem 1.5rem;
  background: rgba(0, 0, 0, 0.28);
  color: #cbd5e1;
  font-size: 0.88rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
  display: flex;
  align-items: flex-start;
  flex-shrink: 0;
}

.stylish-lightbox-stage {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.25rem 4.5rem;
  position: relative;
  background: radial-gradient(circle at center, rgba(30, 41, 59, 0.55) 0%, rgba(10, 14, 23, 0.95) 100%);
  overflow: hidden;
}

.stylish-image-frame {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
}

.stylish-main-img {
  max-width: 100%;
  max-height: 64vh;
  width: auto;
  height: auto;
  object-fit: contain;
  border-radius: 14px;
  box-shadow: 0 15px 45px rgba(0, 0, 0, 0.75), 0 0 30px rgba(212, 175, 55, 0.1);
}

.stylish-nav-btn {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  background: rgba(15, 23, 42, 0.75);
  border: 1px solid rgba(212, 175, 55, 0.4);
  color: #ffffff;
  width: 50px;
  height: 50px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  backdrop-filter: blur(10px);
  transition: all 0.25s ease;
  z-index: 10;
  font-size: 1.3rem;
}
.stylish-nav-btn:hover {
  background: linear-gradient(135deg, #d4af37 0%, #aa7c11 100%);
  color: #ffffff;
  border-color: #d4af37;
  transform: translateY(-50%) scale(1.1);
  box-shadow: 0 0 24px rgba(212, 175, 55, 0.55);
}
.stylish-nav-prev {
  left: 1.5rem;
}
.stylish-nav-next {
  right: 1.5rem;
}

.stylish-thumbs-strip {
  padding: 0.5rem 0.5rem;
  background: rgba(0, 0, 0, 0.5);
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  overflow-x: auto;
  scrollbar-width: thin;
  flex-shrink: 0;
}
.stylish-thumbs-strip::-webkit-scrollbar {
  height: 6px;
}
.stylish-thumbs-strip::-webkit-scrollbar-thumb {
  background: rgba(212, 175, 55, 0.45);
  border-radius: 4px;
}

.stylish-thumb-item {
  width: 34px;
  height: 34px;
  border-radius: 12px;
  overflow: hidden;
  cursor: pointer;
  flex-shrink: 0;
  border: 2px solid transparent;
  opacity: 0.5;
  transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
  position: relative;
}
.stylish-thumb-item img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.stylish-thumb-item:hover {
  opacity: 0.95;
  transform: translateY(-2px);
}
.stylish-thumb-item.active {
  opacity: 1;
  border-color: #d4af37;
  box-shadow: 0 0 18px rgba(212, 175, 55, 0.75);
  transform: translateY(-2px) scale(1.08);
}

/* Lightbox Fade Transition */
.stylish-lightbox-fade-enter-active,
.stylish-lightbox-fade-leave-active {
  transition: opacity 0.25s ease;
}
.stylish-lightbox-fade-enter-from,
.stylish-lightbox-fade-leave-to {
  opacity: 0;
}

.image-slide-fade-enter-active {
  transition: all 0.22s ease-out;
}
.image-slide-fade-leave-active {
  transition: all 0.15s ease-in;
}
.image-slide-fade-enter-from {
  opacity: 0;
  transform: scale(0.96);
}
.image-slide-fade-leave-to {
  opacity: 0;
  transform: scale(1.04);
}

@media (min-width: 1400px) {
  .stylish-lightbox-container {
    max-width: 1350px;
  }
  .stylish-main-img {
    max-height: 67vh;
  }
  .stylish-thumb-item {
    width: 72px;
    height: 72px;
  }
}

@media (max-width: 991.98px) {
  .stylish-lightbox-stage {
    padding: 1rem 3.5rem;
  }
  .stylish-main-img {
    max-height: 55vh;
  }
}

@media (max-width: 575.98px) {
  .stylish-lightbox-overlay {
    padding: 0.5rem;
  }
  .stylish-lightbox-container {
    border-radius: 16px;
    height: 94vh;
    max-height: 94vh;
    width: 100%;
  }
  .stylish-lightbox-header {
    padding: 0.75rem 1rem;
  }
  .stylish-lightbox-desc {
    padding: 0.5rem 1rem;
    font-size: 0.8rem;
  }
  .stylish-lightbox-stage {
    padding: 0.75rem 2.5rem;
  }
  .stylish-main-img {
    max-height: 48vh;
  }
  .stylish-nav-btn {
    width: 36px;
    height: 36px;
    font-size: 0.95rem;
  }
  .stylish-nav-prev {
    left: 0.4rem;
  }
  .stylish-nav-next {
    right: 0.4rem;
  }
  .stylish-thumb-item {
    width: 48px;
    height: 48px;
  }
}
</style>
