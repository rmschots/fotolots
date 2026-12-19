// URLs of a Diensten photo in the sizes the resize extension makes, used by the Diensten page and the Home tiles

export function dienstImageUrlSmall(imageId: string) {
  return `https://firebasestorage.googleapis.com/v0/b/fotolots.appspot.com/o/diensten%2Fresized%2F${imageId}_150x150.avif?alt=media`;
}

export function dienstImageUrlMedium(imageId: string) {
  return `https://firebasestorage.googleapis.com/v0/b/fotolots.appspot.com/o/diensten%2Fresized%2F${imageId}_600x900.avif?alt=media`;
}

export function dienstImageUrlBig(imageId: string) {
  return `https://firebasestorage.googleapis.com/v0/b/fotolots.appspot.com/o/diensten%2Fresized%2F${imageId}_1920x1920.avif?alt=media`;
}

// the dimensions of these photos aren't stored, so the widths are those of the boxes the sizes are made to fit in
export function dienstImageSrcset(imageId: string) {
  return `${dienstImageUrlMedium(imageId)} 600w, ${dienstImageUrlBig(imageId)} 1920w`;
}

// the next smaller size to try when a size fails to load
export function dienstImageFallback(imageId: string): (currentUrl: string) => string {
  return (currentUrl: string) => {
    if (currentUrl === dienstImageUrlBig(imageId)) {
      return dienstImageUrlMedium(imageId);
    } else if (currentUrl === dienstImageUrlMedium(imageId)) {
      return dienstImageUrlSmall(imageId);
    }
    return '/assets/processing.png';
  };
}

// "HUWELIJK" -> "huwelijk", the id of the service on the Diensten page
export function dienstAnchor(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, '-');
}
