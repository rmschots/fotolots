// Photos in Cloud Storage. Uploads go into a folder; the resize extension stores each one again in IMAGE_SIZES as
// <folder>/resized/<id>_<size>.avif, fitting the photo inside a box of that size. The resized files show up a few
// moments after an upload.

export const IMAGE_SIZES = ['150x150', '600x900', '1920x1920', '5000x5000'] as const;
export type ImageSize = typeof IMAGE_SIZES[number];

export const DIENSTEN_FOLDER = 'diensten';
export const OVER_MIJ_FOLDER = 'overMij';
// the old home page tiles; nothing shows these anymore, the maintenance page still checks them
export const HOME_DIENSTEN_FOLDER = 'home/diensten';

export function portfolioFolder(categoryName: string): string {
  return `portfolio/${categoryName.toLowerCase()}`;
}

// shown when even the smallest size isn't there yet
export const PROCESSING_IMAGE = '/assets/processing.png';

// the whole path is encoded: folder names like "portfolio/huwelijk g&m" contain a space, which would split a URL in
// a srcset
export function storageImageUrl(folder: string, imageId: string, size: ImageSize): string {
  const path = `${folder}/resized/${imageId}_${size}.avif`;
  return `https://firebasestorage.googleapis.com/v0/b/fotolots.appspot.com/o/${encodeURIComponent(path)}?alt=media`;
}

// With the photo's dimensions the widths are exact. Without them they are the widths of the boxes: right for most
// photos at 600x900, too large for portrait photos at the bigger sizes, which only makes the browser take a bigger
// size a little sooner.
export function storageImageSrcset(folder: string, imageId: string, sizes: ImageSize[],
                                   dimensions?: { width: number, height: number }): string {
  return sizes
    .map(size => `${storageImageUrl(folder, imageId, size)} ${dimensions ? resizedWidth(dimensions, size) : box(size).width}w`)
    .join(', ');
}

// for an image that failed to load: the URL of the next smaller size, or PROCESSING_IMAGE after the smallest
export function nextSmallerImageUrl(folder: string, imageId: string): (failedUrl: string) => string {
  return failedUrl => {
    const index = IMAGE_SIZES.findIndex(size => failedUrl === storageImageUrl(folder, imageId, size));
    return index > 0 ? storageImageUrl(folder, imageId, IMAGE_SIZES[index - 1]) : PROCESSING_IMAGE;
  };
}

// (error) handler for the admin thumbnails, which only use the smallest size
export function showProcessingImage(event: Event) {
  const img = event.target as HTMLImageElement;
  if (!img.src.endsWith(PROCESSING_IMAGE)) {
    img.src = PROCESSING_IMAGE;
  }
}

function box(size: ImageSize): { width: number, height: number } {
  const [width, height] = size.split('x').map(Number);
  return {width, height};
}

function resizedWidth(dimensions: { width: number, height: number }, size: ImageSize): number {
  const {width, height} = box(size);
  return Math.round(dimensions.width * Math.min(1, width / dimensions.width, height / dimensions.height));
}
