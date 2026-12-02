<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import PdfViewer, { type PageInfo } from '../components/PdfViewer.vue'
import SignatureDetail from '../components/SignatureDetail.vue'
import VerifyResult from '../components/VerifyResult.vue'
import { api } from '../api/client'
import type { SavedDocument, VerifyResponse } from '../api/types'
import { savedFile } from '../lib/saved'
import { describeResult } from '../lib/status'
import { useDocument } from '../stores/document'

// Lebar halaman yang tampil, agar nama berkas sejajar dengan halaman tegak maupun lanskap (T-018).
const pageWidth = ref<number | null>(null)
const router = useRouter()
const doc = useDocument()

const result = ref<VerifyResponse | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)
const showDetail = ref(false)
const renewing = ref(false)
const renewedPath = ref<string | null>(null)
const archiving = ref(false)
const archivedPath = ref<string | null>(null)

const canRenew = computed(() => (result.value ? describeResult(result.value).canRenew : false))
const canArchive = computed(() => (result.value ? describeResult(result.value).canArchive : false))

async function verify() {
  if (!doc.file) return
  loading.value = true
  error.value = null
  try {
    const form = new FormData()
    form.append('file', doc.file)
    result.value = await (await api.postForm('/api/me/verify', form)).json()
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Verifikasi gagal'
  } finally {
    loading.value = false
  }
}

async function renew() {
  if (!doc.file) return
  renewing.value = true
  error.value = null
  try {
    const form = new FormData()
    form.append('file', doc.file)
    const saved = (await (await api.postForm('/api/me/renew', form)).json()) as SavedDocument
    // Hasil perpanjangan menjadi dokumen yang ditampilkan, lalu diverifikasi ulang.
    await doc.set(savedFile(saved))
    renewedPath.value = saved.savedPath
    await verify()
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Perpanjangan gagal'
  } finally {
    renewing.value = false
  }
}

/** Arsip (T-028): document timestamp TSA ML-DSA di atas dokumen B-LT, lalu hasilnya diverifikasi ulang. */
async function archive() {
  if (!doc.file) return
  archiving.value = true
  error.value = null
  try {
    const form = new FormData()
    form.append('file', doc.file)
    const saved = (await (await api.postForm('/api/me/archive', form)).json()) as SavedDocument
    await doc.set(savedFile(saved))
    archivedPath.value = saved.savedPath
    await verify()
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Pengarsipan gagal'
  } finally {
    archiving.value = false
  }
}

onMounted(async () => {
  if (!doc.bytes) {
    await router.replace('/unggah/verifikasi')
    return
  }
  await verify()
})
</script>

<template>
  <div class="work">
    <div class="viewer">
      <div class="fname" :style="pageWidth ? { maxWidth: pageWidth + 'px' } : undefined"><b>{{ doc.file?.name }}</b></div>
      <PdfViewer
        v-if="doc.bytes"
        :data="doc.bytes"
        @page="(p: PageInfo) => (pageWidth = p.viewport.width)"
        @error="error = $event"
      />
    </div>
    <div class="panel">
      <p v-if="loading" class="hint" role="status">Memeriksa tanda tangan…</p>
      <VerifyResult v-else-if="result" :result="result" />
      <p v-if="error" class="err" role="alert">{{ error }}</p>
      <div v-if="renewedPath" class="saved on" role="status">
        <AppIcon name="check" />
        <span>Keabsahan diperpanjang dan tersimpan di<br /><code>{{ renewedPath }}</code></span>
      </div>
      <div v-if="archivedPath" class="saved on" role="status">
        <AppIcon name="check" />
        <span>Dokumen diarsipkan (document timestamp ML-DSA) dan tersimpan di<br /><code>{{ archivedPath }}</code></span>
      </div>
      <button v-if="canRenew && !loading" class="btn p w" type="button" :disabled="renewing" @click="renew">
        {{ renewing ? 'Memperpanjang…' : 'Perpanjang keabsahan' }}
      </button>
      <button v-if="canArchive && !loading" class="btn p w" type="button" :disabled="archiving" @click="archive">
        {{ archiving ? 'Mengarsipkan…' : 'Arsipkan (tambah document timestamp)' }}
      </button>
      <button
        v-if="result && result.signatures.length && !loading"
        class="btn w"
        :class="{ p: !canRenew && !canArchive }"
        type="button"
        @click="showDetail = true"
      >
        Lihat detail
      </button>
      <RouterLink class="btn w" style="text-decoration: none" to="/unggah/verifikasi">Verifikasi dokumen lain</RouterLink>
    </div>
    <SignatureDetail v-if="showDetail && result" :result="result" @close="showDetail = false" />
  </div>
</template>
