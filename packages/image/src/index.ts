// ─── @cms/image — Responsive Image Helpers ───────────────────────────────────
// From Proposal 04. Frontend helpers for responsive images and URL generation.

export interface ImageField {
  _type: 'image'
  asset: { _ref: string; url?: string }
  crop?: { top: number; bottom: number; left: number; right: number }
  hotspot?: { x: number; y: number; height: number; width: number }
  alt: string
}

export interface TransformParams {
  w?: number
  h?: number
  fit?: 'clip' | 'crop' | 'fill' | 'max' | 'min'
  'fp-x'?: number
  'fp-y'?: number
  fm?: 'webp' | 'jpeg' | 'png' | 'avif'
  q?: number
  blur?: number
}

export interface ResponsiveImageOptions {
  widths: number[]
  sizes?: string
  format?: 'webp' | 'jpeg' | 'png' | 'avif'
  quality?: number
  fit?: 'clip' | 'crop' | 'fill' | 'max' | 'min'
}

export interface SrcSetResult {
  src: string
  srcSet: string
  width: number
  height: number
  aspectRatio: number
  alt: string
}

/**
 * Build a transformed image URL from an image field.
 */
export function imageUrl(image: ImageField, params: TransformParams = {}, baseUrl = ''): string {
  if (!image?.asset) return ''

  const assetUrl = image.asset.url ?? image.asset._ref
  const searchParams = new URLSearchParams()

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) searchParams.set(key, String(value))
  }

  const qs = searchParams.toString()
  return qs ? `${baseUrl}${assetUrl}?${qs}` : `${baseUrl}${assetUrl}`
}

/**
 * Generate a responsive srcset for an image field.
 */
export function responsiveImage(
  image: ImageField,
  options: ResponsiveImageOptions,
  baseUrl = '',
): SrcSetResult {
  const { widths, format = 'webp', quality = 80, fit = 'crop' } = options

  // Default dimensions (would come from asset metadata in production)
  const originalWidth = 1600
  const originalHeight = 900

  const srcSetParts = widths.map(w => {
    const params: TransformParams = { w, fm: format, q: quality, fit }
    const url = imageUrl(image, params, baseUrl)
    return `${url} ${w}w`
  })

  const largestWidth = Math.max(...widths)

  return {
    src: imageUrl(image, { w: largestWidth, fm: format, q: quality, fit }, baseUrl),
    srcSet: srcSetParts.join(', '),
    width: originalWidth,
    height: originalHeight,
    aspectRatio: originalWidth / originalHeight,
    alt: image.alt ?? '',
  }
}

/**
 * Build a picture element with multiple format fallbacks.
 */
export function pictureSources(
  image: ImageField,
  options: ResponsiveImageOptions,
  baseUrl = '',
): { type: string; srcSet: string }[] {
  const formats = options.format ? [options.format] : ['avif', 'webp', 'jpeg']

  return formats.map(format => ({
    type: `image/${format}`,
    srcSet: responsiveImage(image, { ...options, format: format as any }, baseUrl).srcSet,
  }))
}

/**
 * Generate a low-quality placeholder (LQIP) URL.
 */
export function placeholderUrl(image: ImageField, baseUrl = ''): string {
  return imageUrl(image, { w: 20, blur: 10, q: 30 }, baseUrl)
}

/**
 * CSS object-fit style for an image with hotspot.
 */
export function hotspotStyle(image: ImageField): Record<string, string> {
  if (!image?.hotspot) return { objectFit: 'cover' }

  return {
    objectFit: 'cover' as string,
    objectPosition: `${image.hotspot.x * 100}% ${image.hotspot.y * 100}%`,
  }
}
