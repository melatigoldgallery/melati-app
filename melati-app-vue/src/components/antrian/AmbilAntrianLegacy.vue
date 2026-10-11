<template>
  <div class="kiosk-page">
    <!-- Background Wrapper to prevent horizontal overflow -->
    <div class="kiosk-background-wrapper">
      <!-- Blur Orbs for modern glassmorphic background -->
      <div class="blur-circle gold-blur"></div>
      <div class="blur-circle dark-blur"></div>

      <!-- Decorative Elements -->
      <div class="gold-decoration top-left"></div>
      <div class="gold-decoration bottom-right"></div>
    </div>

    <div class="kiosk-container container-fluid d-flex flex-column justify-content-between py-4">
      <!-- Header -->
      <header class="text-center mt-3 animate-fade-in position-relative">
        <!-- Back Button (Arrow Left) -->
        <button 
          type="button" 
          class="back-btn-kiosk position-absolute start-0 top-0 mt-2 ms-3 d-flex align-items-center justify-content-center"
          @click="goBack"
          title="Kembali"
        >
          <i class="fas fa-arrow-left"></i>
        </button>

        <!-- Language Toggle -->
        <div class="lang-toggle-wrapper position-absolute end-0 top-0 mt-2 me-3 d-none d-md-block">
          <div class="lang-toggle-pill">
            <button 
              type="button"
              class="lang-btn" 
              :class="{ active: currentLang === 'id' }" 
              @click="currentLang = 'id'"
            >
              Bahasa
            </button>
            <button 
              type="button"
              class="lang-btn" 
              :class="{ active: currentLang === 'en' }" 
              @click="currentLang = 'en'"
            >
              English
            </button>
          </div>
        </div>
        
        <div class="lang-toggle-wrapper d-block d-md-none mb-3 text-center">
          <div class="lang-toggle-pill d-inline-flex">
            <button 
              type="button"
              class="lang-btn" 
              :class="{ active: currentLang === 'id' }" 
              @click="currentLang = 'id'"
            >
              Bahasa
            </button>
            <button 
              type="button"
              class="lang-btn" 
              :class="{ active: currentLang === 'en' }" 
              @click="currentLang = 'en'"
            >
              English
            </button>
          </div>
        </div>

        <div class="logo-container justify-content-center" style="cursor: pointer" @click="handleLogoClick">
          <img src="/img/Melati.jfif" alt="Logo" class="logo gold-shimmer" />
          <h1 class="brand-name">{{ brandName }}</h1>
        </div>
        <p class="subtitle text-muted mt-4" v-html="t('subtitle')"></p>
      </header>

      <!-- Main Options Grid (Hero Single Card) -->
      <main class="container my-auto animate-slide-up d-flex justify-content-center align-items-center">
        <div class="hero-card-wrapper w-100 d-flex justify-content-center">
          <div
            class="kiosk-card hero-kiosk-card text-center"
            :class="{ 'is-loading': loading }"
            @click="takeQueue(0)"
            role="button"
            :tabindex="loading ? -1 : 0"
            :aria-disabled="loading"
          >
            <!-- Glowing ambient badge -->
            <div class="card-ambient-glow"></div>

            <!-- Top Crown / Icon Badge -->
            <div class="hero-icon-container">
              <div class="card-icon-wrapper hero-icon-wrapper">
                <i v-if="!loading" class="fas fa-ticket-alt"></i>
                <span v-else class="spinner-border spinner-border-lg text-white" role="status"></span>
              </div>
            </div>

            <!-- Title & Subtitle -->
            <h2 class="card-title hero-title">{{ t('titleA') }}</h2>
            <p class="card-desc hero-desc text-muted mb-3">{{ t('descA') }}</p>

            <!-- Next Ticket Preview Box -->
            <div class="next-ticket-preview-box my-3">
              <div class="preview-header">
                <i class="fas fa-clock text-gold me-2"></i>
                <span class="preview-label">{{ t('nextTicketLabel') }}</span>
              </div>
              <div class="preview-number-display">
                <span class="preview-number">{{ nextTicketNumber }}</span>
              </div>
            </div>

            <!-- Large Hero Action Button -->
            <div class="hero-button-wrapper mt-3 w-100">
              <button
                type="button"
                class="btn-action hero-btn-action"
                :disabled="loading"
                @click.stop="takeQueue(0)"
              >
                <template v-if="loading">
                  <span class="spinner-border spinner-border-sm me-2" role="status"></span>
                  <span>{{ t('processingTicket') }}</span>
                </template>
                <template v-else>
                  <i class="fas fa-hand-pointer me-2 touch-hand-icon"></i>
                  <span>{{ t('takeQueue') }}</span>
                </template>
              </button>
            </div>

            <!-- Friendly bottom helper cue -->
            <div class="touch-cue text-muted mt-3">
              <i class="fas fa-fingerprint me-1 text-gold"></i>
              <span>{{ t('touchInstruction') }}</span>
            </div>
          </div>
        </div>
      </main>

      <!-- Footer -->
      <footer class="text-center mb-2 text-muted animate-fade-in">
        <p class="mb-0 font-monospace small">&copy; 2026 Melati Gold Shop. All rights reserved.</p>
      </footer>
    </div>

    <!-- Success Modal Overlay -->
    <Transition name="fade">
      <div v-if="showSuccess" class="modal-overlay d-flex align-items-center justify-content-center">
        <div class="kiosk-modal text-center gold-border p-5">
          <div class="success-icon mb-4">
            <i class="fas fa-check-circle"></i>
          </div>
          <h3 class="modal-label">{{ t('successLabel') }}</h3>
          <div class="ticket-number my-4">{{ newTicketNumber }}</div>
          <p class="modal-category text-uppercase fw-bold">{{ getCategoryLabel(newTicketIndex) }}</p>
          
          <div v-if="isElectronApp" class="alert alert-warning mt-4 text-start small border-0 shadow-sm">
            <div class="d-flex align-items-center gap-2 mb-2">
              <i class="fas fa-info-circle text-warning fs-5"></i>
              <strong>{{ t('infoPrint') }}</strong>
            </div>
            <div v-if="printStatus === 'printing'" class="text-muted">
              <span class="spinner-border spinner-border-sm me-2 text-warning" role="status"></span>
              {{ t('statusPrinting') }}
            </div>
            <div v-else-if="printStatus === 'success'" class="text-success">
              <i class="fas fa-print me-2"></i> {{ t('statusSuccess') }}
            </div>
            <div v-else class="text-danger">
              <i class="fas fa-exclamation-triangle me-2"></i> {{ t('statusError') }}
            </div>
          </div>

          <div class="countdown-bar mt-4">
            <div class="countdown-fill" :style="{ width: (countdown / 5) * 100 + '%' }"></div>
          </div>
          <button class="btn btn-gold w-100 mt-4 py-3 fw-bold" @click="closeSuccess">
            {{ t('closeBtn') }} ({{ countdown }}s)
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from "vue";
import { useRouter } from "vue-router";
import { addCustomerQueue, subscribeQueue, padNumber } from "@/services/antrian-service-legacy";
import { getTodayStringWITA } from "@/services/antrian-service";
import { isElectron, printJob } from "@/utils/printHelper";

const props = defineProps({
  activeFloor: {
    type: String,
    default: "L1"
  }
});

const router = useRouter();

function goBack() {
  router.back();
}

const brandName = computed(() => {
  return props.activeFloor === "L2" ? "Melati Gold Young" : "Melati Gold Shop";
});

let logoClickCount = 0;
let logoClickTimeout = null;

function handleLogoClick() {
  logoClickCount++;
  if (logoClickCount >= 3) {
    logoClickCount = 0;
    if (logoClickTimeout) {
      clearTimeout(logoClickTimeout);
      logoClickTimeout = null;
    }
    if (window.electronAPI && window.electronAPI.toggleMenuBar) {
      window.electronAPI.toggleMenuBar();
    }
    return;
  }
  if (logoClickTimeout) clearTimeout(logoClickTimeout);
  logoClickTimeout = setTimeout(() => {
    logoClickCount = 0;
  }, 1000);
}

const queueState = ref(null);
const loading = ref(false);
const showSuccess = ref(false);
const newTicketNumber = ref("");
const newTicketIndex = ref(0);
const printStatus = ref("idle");
const countdown = ref(5);
const isElectronApp = ref(false);
let timer = null;
let audioCtx = null;

const nextTicketNumber = computed(() => {
  const resolvedFloor = props.activeFloor || "";
  const letter = "A";
  const hasFirebaseState = !!queueState.value;
  const dbCurrent = (hasFirebaseState && queueState.value.counters && queueState.value.counters[letter]) || 0;
  
  const todayStr = getTodayStringWITA();
  const localKey = `kiosk_queue_counter_legacy_${resolvedFloor}_${letter}`;
  let localCurrent = 0;
  try {
    const rawLocal = localStorage.getItem(localKey);
    if (rawLocal) {
      const parsed = JSON.parse(rawLocal);
      if (parsed.date === todayStr) {
        localCurrent = parsed.count ?? 0;
      }
    }
  } catch (e) {
    /* ignore */
  }

  const isDbReset = hasFirebaseState && 
    (!queueState.value.counters || 
     Object.values(queueState.value.counters).every(v => v === 0));
  
  const currentCount = isDbReset ? 0 : Math.max(localCurrent, dbCurrent);
  const newCount = currentCount + 1 > 50 ? 1 : currentCount + 1;
  return letter + padNumber(newCount);
});

const currentLang = ref("id");

const t = (key) => {
  const dictionary = {
    id: {
      subtitle: "Selamat datang! Silakan ambil nomor antrian Anda.<br />Sembari menunggu nomor dipanggil, silakan melihat-lihat koleksi perhiasan cantik kami.",
      titleA: "LAYANAN ANTRIAN",
      descA: "Sentuh layar atau tekan tombol untuk mengambil nomor antrean Anda.",
      nextTicketLabel: "Nomor Antrian Berikutnya",
      touchInstruction: "Sentuh layar atau tombol untuk mengambil tiket",
      processingTicket: "Sedang memproses tiket...",
      titleB: "PRIORITAS",
      descB: "Layanan khusus untuk Lansia, Ibu Hamil, Penyandang Disabilitas, atau Ibu dengan Balita.",
      titleC: "SERVIS / REPARASI",
      descC: "Untuk pencucian perhiasan, patri, pasang batu, atau perbaikan perhiasan.",
      titleD: "JUAL EMAS",
      descD: "Untuk pelanggan yang ingin menjual kembali perhiasan emasnya ke toko.",
      takeQueue: "Ambil Antrian",
      queueLabel: "Nomor Antrian",
      successLabel: "NOMOR ANTRIAN ANDA",
      closeBtn: "TUTUP",
      infoPrint: "Informasi Pencetakan:",
      statusPrinting: "Sedang mencetak kertas antrian...",
      statusSuccess: "Kertas antrian berhasil dicetak. Silakan ambil tiket Anda!",
      statusError: "Printer tidak aktif / offline. Silakan foto atau catat nomor antrian di atas."
    },
    en: {
      subtitle: "Welcome! Please take your queue number.<br />While waiting for your turn, feel free to browse our beautiful jewelry collections.",
      titleA: "QUEUE SERVICE",
      descA: "Touch the screen or press the button to get your queue ticket.",
      nextTicketLabel: "Next Queue Number",
      touchInstruction: "Touch screen or button to take ticket",
      processingTicket: "Processing ticket...",
      titleB: "PRIORITY",
      descB: "Special service for elderly, pregnant women, disabled, or mothers with toddlers.",
      titleC: "REPAIR / SERVICE",
      descC: "For jewelry cleaning, soldering, stone setting, or jewelry repairs.",
      titleD: "SELL GOLD",
      descD: "For customers who want to sell gold jewelry back to the shop.",
      takeQueue: "Take Ticket",
      queueLabel: "Queue Number",
      successLabel: "YOUR QUEUE NUMBER",
      closeBtn: "CLOSE",
      infoPrint: "Printing Information:",
      statusPrinting: "Printing queue ticket...",
      statusSuccess: "Queue ticket printed successfully. Please take your ticket!",
      statusError: "Printer is offline. Please take a photo or note down the queue number above."
    }
  };
  return dictionary[currentLang.value]?.[key] || key;
};

const categoryLabels = ["Antrean", "Khusus / Prioritas", "Servis / Reparasi", "Pembelian Emas"];
const getCategoryLabel = (index) => categoryLabels[index] || "Umum";

function playNotif() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    
    osc.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5
    gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
    osc.frequency.setValueAtTime(880, audioCtx.currentTime + 0.15); // A5
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.6);
    
    osc.start();
    osc.stop(audioCtx.currentTime + 0.6);
  } catch (e) {
    console.warn("Audio play failed:", e);
  }
}

async function takeQueue(letterIndex) {
  if (loading.value) return;
  loading.value = true;
  printStatus.value = "printing";
  
  try {
    // 1. Generate number in RTDB
    const ticketNum = await addCustomerQueue(letterIndex, props.activeFloor);
    newTicketNumber.value = ticketNum;
    newTicketIndex.value = letterIndex;
    showSuccess.value = true;
    playNotif();
    
    // Start countdown
    countdown.value = 5;
    if (timer) clearInterval(timer);
    timer = setInterval(() => {
      countdown.value--;
      if (countdown.value <= 0) {
        closeSuccess();
      }
    }, 1000);

    // 2. Call print job if Electron
    if (isElectronApp.value) {
      const dateObj = new Date();
      const dateStr = dateObj.toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
      });
      const timeStr = dateObj.toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      });

      const res = await printJob("queue", {
        queueNumber: ticketNum,
        queueType: getCategoryLabel(letterIndex),
        dateStr,
        timeStr,
        floor: props.activeFloor,
        lang: currentLang.value,
        isLegacy: true
      });

      if (res && res.success) {
        printStatus.value = "success";
      } else {
        printStatus.value = "error";
      }
    } else {
      printStatus.value = "success"; // silent
    }
  } catch (err) {
    console.error("Failed to take legacy queue or print:", err);
    printStatus.value = isElectronApp.value ? "error" : "success";
  } finally {
    loading.value = false;
  }
}

function closeSuccess() {
  if (timer) clearInterval(timer);
  showSuccess.value = false;
}

let unsubQueue = null;

function setupQueueSubscription() {
  if (unsubQueue) unsubQueue();
  unsubQueue = subscribeQueue(props.activeFloor, (state) => {
    queueState.value = state;
  });
}

onMounted(() => {
  isElectronApp.value = isElectron();
  setupQueueSubscription();
});

watch(
  () => props.activeFloor,
  () => {
    setupQueueSubscription();
  }
);

onUnmounted(() => {
  if (timer) clearInterval(timer);
  if (unsubQueue) unsubQueue();
});
</script>

<style scoped>
@import url("https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;500;600;700&family=Poppins:wght@300;400;500;600;700&display=swap");

.kiosk-page {
  font-family: "Poppins", sans-serif;
  background-color: #f9f5eb;
  color: #3a2c1c;
  height: 100vh;
  width: 100%;
  position: fixed;
  top: 0;
  left: 0;
  overflow: hidden;
  z-index: 9999;
}

.kiosk-container {
  height: 100%;
  position: relative;
  z-index: 10;
}

.kiosk-background-wrapper {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  pointer-events: none;
  z-index: 1;
}

.blur-circle {
  position: absolute;
  border-radius: 50%;
  filter: blur(120px);
  z-index: 1;
  opacity: 0.12;
  pointer-events: none;
}
.gold-blur {
  top: -10%;
  right: 10%;
  width: 450px;
  height: 450px;
  background: #d4af37;
}
.dark-blur {
  bottom: -10%;
  left: 10%;
  width: 550px;
  height: 550px;
  background: #3a2c1c;
}

.gold-decoration {
  position: fixed;
  opacity: 0.05;
  z-index: 2;
  pointer-events: none;
}
.gold-decoration.top-left {
  top: 5%;
  left: -2%;
  width: 250px;
  height: 250px;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><path fill='%23d4af37' d='M50,0 L100,50 L50,100 L0,50 Z'/></svg>");
  background-repeat: no-repeat;
  transform: rotate(15deg);
}
.gold-decoration.bottom-right {
  bottom: 5%;
  right: -2%;
  width: 300px;
  height: 300px;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><circle fill='%23d4af37' cx='50' cy='50' r='50'/></svg>");
  background-repeat: no-repeat;
  transform: rotate(-10deg);
}

.logo-container {
  display: flex;
  align-items: center;
  gap: 1rem;
}
.logo {
  width: 75px;
  height: 75px;
  border-radius: 50%;
  object-fit: cover;
  border: 2px solid #d4af37;
  box-shadow: 0 0 15px rgba(212, 175, 55, 0.35);
}
.brand-name {
  font-family: "Playfair Display", serif;
  font-weight: 700;
  font-size: 3rem;
  color: #3a2c1c;
  margin-bottom: 0;
}
.subtitle {
  font-size: 1.5rem;
}

/* Kiosk Cards - Hero Single Card */
.hero-card-wrapper {
  max-width: 620px;
}

.kiosk-card.hero-kiosk-card {
  background: rgba(255, 255, 255, 0.86);
  backdrop-filter: blur(25px);
  -webkit-backdrop-filter: blur(25px);
  border: 1.5px solid rgba(212, 175, 55, 0.35);
  border-radius: 32px;
  padding: 2.75rem 2.25rem;
  box-shadow: 0 20px 50px rgba(58, 44, 28, 0.08), 0 0 0 1px rgba(212, 175, 55, 0.15);
  transition: all 0.4s cubic-bezier(0.16, 1, 0.3, 1);
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  position: relative;
  overflow: hidden;
  cursor: pointer;
  user-select: none;
  width: 100%;
}

.card-ambient-glow {
  position: absolute;
  top: -60px;
  left: 50%;
  transform: translateX(-50%);
  width: 280px;
  height: 280px;
  background: radial-gradient(circle, rgba(212, 175, 55, 0.22) 0%, rgba(212, 175, 55, 0) 70%);
  border-radius: 50%;
  pointer-events: none;
}

.kiosk-card.hero-kiosk-card:hover:not(.is-loading) {
  transform: translateY(-8px) scale(1.01);
  box-shadow: 0 30px 65px rgba(212, 175, 55, 0.24), 0 0 0 2px rgba(212, 175, 55, 0.7);
  background: rgba(255, 255, 255, 0.95);
  border-color: rgba(212, 175, 55, 0.75);
}

.kiosk-card.hero-kiosk-card:active:not(.is-loading) {
  transform: translateY(-2px) scale(0.99);
}

.kiosk-card.hero-kiosk-card.is-loading {
  cursor: wait;
  opacity: 0.9;
}

.hero-icon-container {
  position: relative;
  z-index: 2;
  margin-bottom: 1.25rem;
}

.hero-icon-wrapper {
  width: 86px;
  height: 86px;
  background: linear-gradient(135deg, #f9d776, #9d7e2d);
  border-radius: 24px;
  color: white;
  font-size: 2.3rem;
  box-shadow: 0 12px 28px rgba(157, 126, 45, 0.32), 0 0 0 8px rgba(212, 175, 55, 0.12);
  margin-bottom: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.4s ease, box-shadow 0.4s ease;
}

.kiosk-card.hero-kiosk-card:hover:not(.is-loading) .hero-icon-wrapper {
  transform: scale(1.08) rotate(4deg);
  box-shadow: 0 16px 32px rgba(157, 126, 45, 0.4), 0 0 0 12px rgba(212, 175, 55, 0.2);
}

.card-title.hero-title {
  font-family: "Playfair Display", serif;
  font-weight: 700;
  color: #3a2c1c;
  font-size: 2.1rem;
  letter-spacing: 0.5px;
  margin-bottom: 0.4rem;
}

.card-desc.hero-desc {
  font-size: 1.05rem;
  line-height: 1.55;
  max-width: 460px;
  margin: 0 auto 1.25rem auto;
  color: #634b31 !important;
}

/* Next Ticket Preview Box */
.next-ticket-preview-box {
  background: linear-gradient(180deg, rgba(254, 250, 240, 0.95), rgba(249, 240, 218, 0.8));
  border: 1.5px solid rgba(212, 175, 55, 0.35);
  border-radius: 22px;
  padding: 1rem 2rem;
  width: 100%;
  max-width: 440px;
  box-shadow: inset 0 2px 6px rgba(212, 175, 55, 0.1), 0 6px 18px rgba(58, 44, 28, 0.04);
  transition: border-color 0.3s ease, transform 0.3s ease;
}

.kiosk-card.hero-kiosk-card:hover .next-ticket-preview-box {
  border-color: rgba(212, 175, 55, 0.6);
  transform: translateY(-2px);
}

.preview-header {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.85rem;
  font-weight: 600;
  letter-spacing: 1.5px;
  text-transform: uppercase;
  color: #836720;
  margin-bottom: 0.25rem;
}

.text-gold {
  color: #b8921a;
}

.preview-number-display {
  display: flex;
  align-items: center;
  justify-content: center;
}

.preview-number {
  font-family: "Playfair Display", serif;
  font-size: 3.8rem;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: 2px;
  background: linear-gradient(135deg, #3a2c1c 20%, #836720 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}

/* Action Button */
.hero-button-wrapper {
  display: flex;
  justify-content: center;
}

.btn-action.hero-btn-action {
  background: linear-gradient(135deg, #3a2c1c, #4a3824);
  color: #ffffff;
  padding: 16px 36px;
  border-radius: 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-weight: 600;
  font-size: 1.2rem;
  letter-spacing: 0.5px;
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  width: 100%;
  max-width: 440px;
  border: none;
  cursor: pointer;
  box-shadow: 0 10px 24px rgba(58, 44, 28, 0.18);
}

.kiosk-card.hero-kiosk-card:hover:not(.is-loading) .hero-btn-action {
  background: linear-gradient(135deg, #f9d776, #9d7e2d);
  color: white;
  box-shadow: 0 12px 28px rgba(157, 126, 45, 0.35);
  transform: translateY(-2px);
}

.hero-btn-action:active:not(:disabled) {
  transform: scale(0.97);
}

.hero-btn-action:disabled {
  opacity: 0.7;
  cursor: not-allowed;
}

.touch-hand-icon {
  font-size: 1.25rem;
  animation: handPulse 2s infinite ease-in-out;
}

.arrow-icon {
  transition: transform 0.3s ease;
}

.kiosk-card.hero-kiosk-card:hover:not(.is-loading) .arrow-icon {
  transform: translateX(4px);
}

@keyframes handPulse {
  0%, 100% { transform: scale(1) translateY(0); }
  50% { transform: scale(1.18) translateY(-2px); }
}

.touch-cue {
  font-size: 0.88rem;
  color: #8b7355;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  opacity: 0.9;
}

.gold-border {
  border-radius: 24px;
  background:
    linear-gradient(#ffffff, #ffffff) padding-box,
    linear-gradient(135deg, #d4af37, #f9d776, #d4af37) border-box;
  border: 2px solid transparent;
}

/* Modal Success */
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: rgba(58, 44, 28, 0.5);
  backdrop-filter: blur(10px);
  z-index: 10000;
}
.kiosk-modal {
  background: #ffffff;
  width: 90%;
  max-width: 500px;
  border-radius: 24px;
  box-shadow: 0 25px 60px rgba(0, 0, 0, 0.3);
  position: relative;
}
.success-icon {
  font-size: 5rem;
  color: #9d7e2d;
  animation: scaleUp 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.modal-label {
  font-size: 1.15rem;
  letter-spacing: 2px;
  color: #634b31;
  font-weight: 600;
}
.ticket-number {
  font-family: "Playfair Display", serif;
  font-size: 6.5rem;
  font-weight: 700;
  color: #3a2c1c;
  line-height: 1;
}
.modal-category {
  font-size: 1.25rem;
  color: #9d7e2d;
  letter-spacing: 1px;
}

/* Countdown bar */
.countdown-bar {
  width: 100%;
  height: 5px;
  background: #e9ecef;
  border-radius: 3px;
  overflow: hidden;
}
.countdown-fill {
  height: 100%;
  background: #9d7e2d;
  transition: width 1s linear;
}

.btn-gold {
  background: linear-gradient(135deg, #f9d776, #9d7e2d);
  color: #ffffff;
  border: none;
  border-radius: 14px;
  transition: opacity 0.2s ease;
}
.btn-gold:hover {
  opacity: 0.9;
}

.lang-toggle-wrapper {
  z-index: 15;
}
.lang-toggle-pill {
  background: rgba(58, 44, 28, 0.08);
  border-radius: 30px;
  padding: 3px;
  display: flex;
}
.lang-btn {
  background: transparent;
  border: none;
  color: #634b31;
  padding: 6px 16px;
  border-radius: 30px;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
}
.lang-btn.active {
  background: #3a2c1c;
  color: #ffffff;
  box-shadow: 0 4px 10px rgba(58, 44, 28, 0.15);
}

/* Transitions */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

@keyframes scaleUp {
  0% { transform: scale(0.5); opacity: 0; }
  100% { transform: scale(1); opacity: 1; }
}

@keyframes shimmer {
  0% { left: -150%; }
  50% { left: 150%; }
  100% { left: 150%; }
}

/* Kiosk Back Button Styles */
.back-btn-kiosk {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  border: 1px solid transparent;
  background: transparent;
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  color: #ad9271; /* Dark color for light background contrast */
  font-size: 1.1rem;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  cursor: pointer;
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.05);
  z-index: 10;
}

.back-btn-kiosk:hover {
  background: rgba(212, 175, 55, 0.15);
  color: #836720;
  border-color: rgba(212, 175, 55, 0.7);
  transform: scale(1.08);
  box-shadow: 0 6px 20px rgba(212, 175, 55, 0.2);
}

.back-btn-kiosk:active {
  transform: scale(0.95);
}
</style>
