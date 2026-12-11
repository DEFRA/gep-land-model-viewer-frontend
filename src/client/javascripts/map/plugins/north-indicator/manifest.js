import { NorthIndicatorInit } from './NorthIndicatorInit.jsx'

const RESET_NORTH_DURATION = 300

const buttonSlot = {
  slot: 'top-right',
  showLabel: false,
  order: 2
}

export const manifest = {
  InitComponent: NorthIndicatorInit,

  buttons: [{
    id: 'gepNorthIndicator',
    label: 'Reset bearing to north. To rotate the map, hold Shift and Alt and drag.',
    iconId: 'gepCompass',
    onClick: (_e, { mapProvider }) => {
      mapProvider.map.getView().animate({ rotation: 0, duration: RESET_NORTH_DURATION })
    },
    mobile: { ...buttonSlot, slot: 'right-top' },
    tablet: buttonSlot,
    desktop: buttonSlot
  }],

  icons: [{
    id: 'gepCompass',
    svgContent: [
      '<polygon points="12,1 7,12 17,12" fill="#d4351c" stroke="none"/>',
      '<polygon points="12,23 7,12 17,12" fill="#cecece" stroke="none"/>'
    ].join('')
  }]
}
