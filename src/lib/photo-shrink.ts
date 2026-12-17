/** Shrink a camera photo before upload: phone photos are often 4 MB or more. Browser only. */
export async function shrinkPhoto(file: File, maxSide = 2000, quality = 0.85): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('no blob'))), 'image/jpeg', quality))
  } catch {
    return file
  }
}
