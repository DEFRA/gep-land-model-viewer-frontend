import { config } from '../../config/config.js'
import { hasAcceptedEula, saveEulaAcceptance } from '../common/helpers/eula.js'
import { getSafeRedirect } from '../common/helpers/get-safe-redirect.js'
import { statusCodes } from '../common/constants/status-codes.js'

const errorMessage = 'Confirm that you accept the licence terms to continue'

function render (h, { error = false, accepted = false, returnUrl = '/' } = {}) {
  return h.view('eula/index', {
    pageTitle: `${error ? 'Error: ' : ''}Before you continue`,
    eulaUrl: config.get('eula.url'),
    accepted,
    returnUrl,
    errorMessage: error ? errorMessage : null
  }).code(error ? statusCodes.badRequest : statusCodes.ok)
}

export const eulaGetController = {
  handler (request, h) {
    return render(h, {
      accepted: hasAcceptedEula(request, h),
      returnUrl: getSafeRedirect(request.query.returnUrl)
    })
  }
}

export const eulaPostController = {
  handler (request, h) {
    const returnUrl = getSafeRedirect(request.payload?.returnUrl)
    if (request.payload?.acceptEula !== 'accepted') {
      return render(h, { error: true, returnUrl })
    }

    saveEulaAcceptance(h)
    return h.redirect(returnUrl)
  }
}
