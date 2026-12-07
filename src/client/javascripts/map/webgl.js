import { getSupportedExtensions } from 'ol/webgl.js'

let supported

export function supportsWebGL () {
  supported ??= getSupportedExtensions() !== null
  return supported
}
