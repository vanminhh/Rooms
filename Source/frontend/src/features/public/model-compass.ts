export function createModelCompass(container: HTMLElement, label: string) {
  const compass = document.createElement('div')
  compass.className = 'home-model-compass'
  compass.setAttribute('role', 'img')
  compass.setAttribute('aria-label', label)
  const dial = document.createElement('div')
  dial.className = 'home-model-compass-dial'
  dial.setAttribute('aria-hidden', 'true')
  for (const direction of ['N', 'E', 'S', 'W']) {
    const mark = document.createElement('span')
    mark.textContent = direction
    dial.append(mark)
  }
  compass.append(dial)
  container.append(compass)
  return {
    // Model north points along -Z. OrbitControls measures azimuth from +Z.
    update(azimuth: number) {
      compass.style.setProperty('--compass-angle', azimuth + 'rad')
    },
    dispose() { compass.remove() },
  }
}
