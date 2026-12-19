// "HUWELIJK" -> "huwelijk", the id of the service on the Diensten page, which the Home tiles link to
export function dienstAnchor(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, '-');
}
