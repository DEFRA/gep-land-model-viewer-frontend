import { config } from '../../config/config.js'

export const mapController = {
  handler (_request, h) {
    return h.view('map/index', {
      pageTitle: 'Map',
      findGeoDataUrl: config.get('findGeoDataUrl'),
      guidanceUrl: config.get('guidanceUrl'),
      satisfactionSurveyUrl: config.get('satisfactionSurveyUrl'),
      mapCenter: [config.get('map.center.easting'), config.get('map.center.northing')],
      mapZoom: config.get('map.zoom'),
      featuresMinZoom: config.get('map.featuresMinZoom'),
      landSummaryLoadingDelayMs: config.get('map.landSummaryLoadingDelayMs')
    })
  }
}
