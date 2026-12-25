import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Camera, RefreshCw, Upload, X } from 'lucide-react'
import { Pic } from './ui'

function compressImage(file, maxDim = 800, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read file'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('Invalid image file'))
      img.onload = () => {
        let { width, height } = img
        if (width > maxDim || height > maxDim) {
          const scale = maxDim / Math.max(width, height)
          width = Math.round(width * scale)
          height = Math.round(height * scale)
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/jpeg', quality))
      }
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  })
}

export function PhotoCapture({ value, onChange, onRefetch, refetching = false, showRefetch = false }) {
  const { t } = useTranslation()
  const uploadRef = useRef(null)
  const cameraRef = useRef(null)

  const handleFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const dataUrl = await compressImage(file)
      onChange(dataUrl)
    } catch {
      // ignore invalid image
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="relative">
        <Pic src={value} size="md" />
        {value && value.startsWith('data:image/') && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-stone-800 text-white shadow hover:bg-rose-600"
            aria-label={t('common.remove')}
          >
            <X className="size-3" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input ref={uploadRef} type="file" accept="image/*" onChange={handleFile} className="hidden" />
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFile}
          className="hidden"
        />

        <button
          type="button"
          onClick={() => uploadRef.current?.click()}
          className="btn-ghost min-h-9 px-3 text-[14px]"
        >
          <Upload className="size-4" />
          {t('stock.uploadPhoto')}
        </button>

        <button
          type="button"
          onClick={() => cameraRef.current?.click()}
          className="btn-ghost min-h-9 px-3 text-[14px]"
        >
          <Camera className="size-4" />
          {t('stock.takePhoto')}
        </button>

        {showRefetch && onRefetch && (
          <button
            type="button"
            onClick={onRefetch}
            disabled={refetching}
            className="btn-soft min-h-9 px-3 text-[14px]"
          >
            <RefreshCw className={`size-4 ${refetching ? 'animate-spin' : ''}`} />
            {t('stock.refetchPhoto')}
          </button>
        )}
      </div>
    </div>
  )
}
