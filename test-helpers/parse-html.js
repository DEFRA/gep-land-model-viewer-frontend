import { JSDOM } from 'jsdom'

/**
 * @param {string} html
 * @returns {Document}
 */
export function parseHtml (html) {
  return new JSDOM(html).window.document
}
