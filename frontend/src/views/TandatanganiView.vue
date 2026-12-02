<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import PdfViewer, { type PageInfo } from '../components/PdfViewer.vue'
import SpecimenBox from '../components/SpecimenBox.vue'
import { api } from '../api/client'
import type { SavedDocument } from '../api/types'
import {
  MIN_HEIGHT_PT,
  MIN_WIDTH_PT,
  defaultBox,
  pdfToScreen,
  screenToPdf,
  type PageView,
  type ScreenBox,
} from '../lib/coords'
import { errorBelongsToConfirmation } from '../lib/confirm'
import { savedFile } from '../lib/saved'
import { useDocument } from '../stores/document'
import { useSettings } from '../stores/settings'

const router = useRouter()
const doc = useDocument()
const settings = useSettings()

const page = ref<PageInfo | null>(null)
const box = ref<ScreenBox | null>(null)
const loadError = ref<string | null>(null)
const confirming = ref(false)
const busy = ref(false)
const confirmError = ref<string | null>(null)
const signError = ref<string | null>(null)
const savedPath = ref<string | null>(null)
const archiving = ref(false)
const archivedPath = ref<string | null>(null)
const dialog = ref<InstanceType<typeof ConfirmDialog> | null>(null)

const visible = computed(() => settings.me?.appearance === 'VISIBLE')
const view = computed<PageView | null>(() =>
  page.value
    ? {
        scale: page.value.viewport.scale,
        rotation: page.value.viewport.rotation,
        pageWidthPt: page.value.pageSizePt.width,
        pageHeightPt: page.value.pageSizePt.height,
      }
    : null,
)
const hint = computed(() => {
  if (!visible.value) return 'Tampilan tidak tampak dipilih di Pengaturan.'
  return settings.specimenUrl
    ? 'Memakai spesimen dari Pengaturan.'
    : 'Belum ada spesimen. Unggah di Pengaturan, sementara dipakai teks standar.'
})

onMounted(async () => {
  if (!doc.bytes) {
    await router.replace('/unggah/tandatangani')
    return
  }
  try {
    await settings.load()
  } catch (e) {
    loadError.value = e instanceof Error ? e.message : 'Pengaturan tidak bisa dimuat'
  }
})

function onPage(info: PageInfo) {
  const previous = page.value
  page.value = info
  const v = view.value!
  // Ganti halaman atau ukuran layar: kotak tetap di posisi PDF yang sama, atau ke posisi bawaan bila belum ada.
  if (box.value && previous && previous.pageNumber === info.pageNumber) {
    const prevView: PageView = {
      scale: previous.viewport.scale,
      rotation: previous.viewport.rotation,
      pageWidthPt: previous.pageSizePt.width,
      pageHeightPt: previous.pageSizePt.height,
    }
    box.value = pdfToScreen(screenToPdf(box.value, prevView), v)
  } else {
    box.value = pdfToScreen(defaultBox(v), v)
  }
}

async function sign(secret: string) {
  if (!doc.file || !page.value) return
  busy.value = true
  confirmError.value = null
  signError.value = null
  const form = new FormData()
  form.append('file', doc.file)
  form.append('page', String(page.value.pageNumber))
  if (visible.value && box.value && view.value) {
    const pdf = screenToPdf(box.value, view.value)
    form.append('x', String(pdf.x))
    form.append('y', String(pdf.yFromTop))
    form.append('width', String(pdf.width))
    form.append('height', String(pdf.height))
  }
  form.append(settings.me?.confirmMethod === 'PASSPHRASE' ? 'passphrase' : 'code', secret)
  try {
    const saved = (await (await api.postForm('/api/me/sign', form)).json()) as SavedDocument
    // Masukan pembimbing lapangan: dokumen bertanda tangan langsung tampil di halaman ini, dan menjadi dokumen
    // yang dipakai tombol Verifikasi, sehingga pengguna tidak perlu kembali dan mengunggah ulang.
    await doc.set(savedFile(saved))
    savedPath.value = saved.savedPath
    confirming.value = false
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Tanda tangan gagal'
    if (errorBelongsToConfirmation(e)) {
      confirmError.value = message
      dialog.value?.clear()
    } else {
      confirming.value = false
      signError.value = message
    }
  } finally {
    busy.value = false
  }
}

/**
 * Tanda tangan menghasilkan B-LT (T-028). Arsip menambahkan document timestamp TSA ML-DSA (B-LTA) atas dokumen yang
 * baru ditandatangani; hasilnya menjadi dokumen yang tampil dan yang dipakai tombol Verifikasi.
 */
async function archiveSigned() {
  if (!doc.file) return
  archiving.value = true
  signError.value = null
  try {
    const form = new FormData()
    form.append('file', doc.file)
    const saved = (await (await api.postForm('/api/me/archive', form)).json()) as SavedDocument
    await doc.set(savedFile(saved))
    archivedPath.value = saved.savedPath
  } catch (e) {
    signError.value = e instanceof Error ? e.message : 'Pengarsipan gagal'
  } finally {
    archiving.value = false
  }
}

async function verifySigned() {
  await router.push('/verifikasi')
}

function openConfirm() {
  confirmError.value = null
  confirming.value = true
}
</script>

<template>
  <div class="work">
    <div class="viewer">
      <div class="fname" :style="page ? { maxWidth: page.viewport.width + 'px' } : undefined">
        <b>{{ doc.file?.name }}</b>
      </div>
      <PdfViewer v-if="doc.bytes" :data="doc.bytes" @page="onPage" @error="loadError = $event">
        <SpecimenBox
          v-if="visible && box && page && view && !savedPath"
          v-model="box"
          :bounds="{ width: page.viewport.width, height: page.viewport.height }"
          :min-width="MIN_WIDTH_PT * view.scale"
          :min-height="MIN_HEIGHT_PT * view.scale"
          :image-url="settings.specimenUrl"
          :locked="!!savedPath"
        />
      </PdfViewer>
    </div>
    <div class="panel">
      <div>
        <h2>Tandatangani</h2>
        <p v-if="savedPath" class="sub">Pratinjau di samping adalah dokumen yang sudah ditandatangani.</p>
        <p v-else class="sub">
          {{ visible ? 'Seret spesimen ke tempat tanda tangan.' : 'Dokumen akan ditandatangani tanpa gambar di halaman.' }}
        </p>
      </div>
      <p v-if="!savedPath" class="hint">{{ hint }}</p>
      <p v-if="loadError" class="err" role="alert">{{ loadError }}</p>
      <p v-if="signError" class="err" role="alert">{{ savedPath ? 'Pengarsipan gagal' : 'Tanda tangan gagal' }}: {{ signError }}</p>
      <div v-if="savedPath" class="saved on" role="status">
        <AppIcon name="check" />
        <span>Dokumen ditandatangani dan tersimpan di<br /><code>{{ savedPath }}</code></span>
      </div>
      <div v-if="archivedPath" class="saved on" role="status">
        <AppIcon name="check" />
        <span>Dokumen diarsipkan (document timestamp ML-DSA) dan tersimpan di<br /><code>{{ archivedPath }}</code></span>
      </div>
      <button v-if="!savedPath" class="btn p w" type="button" :disabled="!page || !settings.me" @click="openConfirm">
        Tandatangani
      </button>
      <template v-else>
        <button class="btn p w" type="button" @click="verifySigned">
          Verifikasi dokumen ini
        </button>
        <button v-if="!archivedPath" class="btn w" type="button" :disabled="archiving" @click="archiveSigned">
          {{ archiving ? 'Mengarsipkan…' : 'Arsipkan (tambah document timestamp)' }}
        </button>
        <RouterLink class="btn w" style="text-align: center; text-decoration: none" to="/unggah/tandatangani">
          Tandatangani dokumen lain
        </RouterLink>
      </template>
    </div>
    <ConfirmDialog
      v-if="confirming && settings.me"
      ref="dialog"
      :method="settings.me.confirmMethod"
      :error="confirmError"
      :busy="busy"
      @confirm="sign"
      @cancel="confirming = false"
    />
  </div>
</template>
