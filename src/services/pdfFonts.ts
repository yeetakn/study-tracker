import type { jsPDF } from 'jspdf'

/**
 * Fetches a font shipped in `public/fonts` and returns it as base64 so it can
 * be embedded into a jsPDF document. Shared by report and schedule exports.
 */
export async function loadFontAsBase64(path: string): Promise<string> {
  const response = await fetch(path)

  if (!response.ok) {
    throw new Error(
      `Font dosyası yüklenemedi: ${path}. public/fonts klasörünü ve dosya adlarını kontrol et.`,
    )
  }

  const buffer = await response.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  const chunks: string[] = []
  const chunkSize = 0x8000

  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    chunks.push(
      String.fromCharCode(...bytes.subarray(offset, offset + chunkSize)),
    )
  }

  return btoa(chunks.join(''))
}

/** Registers the Roboto regular/bold faces used for Unicode report text. */
export async function registerReportFonts(pdf: jsPDF): Promise<void> {
  const fontDirectory = `${import.meta.env.BASE_URL}fonts/`

  const [regularFont, boldFont] = await Promise.all([
    loadFontAsBase64(`${fontDirectory}Roboto-Regular.ttf`),
    loadFontAsBase64(`${fontDirectory}Roboto-Bold.ttf`),
  ])

  pdf.addFileToVFS('Roboto-Regular.ttf', regularFont)
  pdf.addFont('Roboto-Regular.ttf', 'Roboto', 'normal')

  pdf.addFileToVFS('Roboto-Bold.ttf', boldFont)
  pdf.addFont('Roboto-Bold.ttf', 'Roboto', 'bold')
}

/** Registers the Helvetica faces used by the weekly schedule PDF export. */
export async function registerScheduleFonts(pdf: jsPDF): Promise<void> {
  const fontDirectory = `${import.meta.env.BASE_URL}fonts/`

  const [regular, bold] = await Promise.all([
    loadFontAsBase64(`${fontDirectory}Helvetica.ttf`),
    loadFontAsBase64(`${fontDirectory}Helvetica-Bold.ttf`),
  ])

  pdf.addFileToVFS('Schedule-Helvetica-Regular.ttf', regular)
  pdf.addFont('Schedule-Helvetica-Regular.ttf', 'ScheduleHelvetica', 'normal')
  pdf.addFileToVFS('Schedule-Helvetica-Bold.ttf', bold)
  pdf.addFont('Schedule-Helvetica-Bold.ttf', 'ScheduleHelvetica', 'bold')
}
