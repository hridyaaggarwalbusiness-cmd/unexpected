const keys = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'Enter',
  'KeyC',
  'KeyM',
  'KeyR',
  'Escape',
  'F3',
  'KeyF',
  'KeyE',
  'KeyH',
  'KeyX',
  'KeyG',
  'KeyQ',
  'KeyZ',
  'KeyB',
  'Tab',
  'ShiftLeft',
  'ShiftRight',
])
export class Input {
  held = new Set()
  get gas() {
    return this.held.has('KeyW') || this.held.has('ArrowUp')
  }
  get brake() {
    return this.held.has('KeyS') || this.held.has('ArrowDown')
  }
  get turn() {
    return (
      +(this.held.has('KeyD') || this.held.has('ArrowRight')) -
      +(this.held.has('KeyA') || this.held.has('ArrowLeft'))
    )
  }
  get handbrake() {
    return this.held.has('Space')
  }
  bind(action, blur) {
    window.addEventListener('keydown', (e) => {
      if (!keys.has(e.code) || e.metaKey || e.ctrlKey || e.altKey) return
      e.preventDefault()
      if (e.repeat) return
      this.held.add(e.code)
      action(e.code)
    })
    window.addEventListener('keyup', (e) => this.held.delete(e.code))
    window.addEventListener('blur', () => {
      this.held.clear()
      blur()
    })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.held.clear()
        blur()
      }
    })
  }
}
