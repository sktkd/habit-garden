// HabitGarden widget for the Scriptable app. made by skat3kid
// Run it once inside Scriptable to log in, then add a Scriptable widget and pick this script.
const SITE = 'https://sktkd.github.io/habit-garden/'
const USER = 'habitgarden.user', PASS = 'habitgarden.pass'
const fm = FileManager.local()
const file = name => fm.joinPath(fm.documentsDirectory(), 'habitgarden-' + name)
const forget = () => ['small', 'medium', 'large', 'extraLarge'].forEach(s => drop(file('garden-' + s + '.png')))
const drop = p => { if (fm.fileExists(p)) fm.remove(p) }

// Widget sizes and positions per screen height.
// Positions from Max Zeryck's transparent widget script (MIT licence).
const PHONES = {
  2532: { small: 474, medium: 1014, large: 1062, left: 78, right: 618, top: 231, middle: 819, bottom: 1407 },
  2556: { small: 474, medium: 1017, large: 1062, left: 81, right: 624, top: 240, middle: 828, bottom: 1416 },
  2622: { small: 486, medium: 1032, large: 1098, left: 87, right: 633, top: 261, middle: 872, bottom: 1485 },
  2796: { small: 510, medium: 1092, large: 1146, left: 98, right: 681, top: 252, middle: 888, bottom: 1524 },
  2868: { small: 510, medium: 1092, large: 1146, left: 114, right: 696, top: 276, middle: 912, bottom: 1548 }
}
// The widget's size in real screen pixels, so the garden is drawn sharp, never stretched.
function pixels(size) {
  const screen = Device.screenResolution()
  const wide = Math.min(screen.width, screen.height), tall = Math.max(screen.width, screen.height)
  const p = PHONES[tall] || { small: wide * 0.41, medium: wide * 0.87, large: wide * 0.91 }
  return {
    w: Math.round(size === 'small' ? p.small : p.medium),
    h: Math.round(size === 'large' || size === 'extraLarge' ? p.large : p.small)
  }
}

// Opens your site in a hidden web view and unlocks the garden there, on this phone.
async function fetchGarden(size) {
  const PICTURE = file('garden-' + size + '.png')
  const web = new WebView()
  await web.loadURL(SITE)
  const login = JSON.stringify([Keychain.get(USER), Keychain.get(PASS), pixels(size)])
  const out = JSON.parse(await web.evaluateJavaScript(`(async () => {
    try {
      for (let i = 0; i < 50 && !window.gardenPicture; i++) await new Promise(r => setTimeout(r, 200))
      completion(JSON.stringify(await window.gardenPicture(...${login})))
    } catch (e) { completion(JSON.stringify({ error: String(e.message || e) })) }
  })(); null`, true))
  if (out.png) fm.write(PICTURE, Data.fromBase64String(out.png))
  else if (!out.error) forget()
  return out
}

async function build(size) {
  const widget = new ListWidget()
  widget.url = SITE
  widget.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000)
  const wall = file('wall-' + size + '.png')
  const PICTURE = file('garden-' + size + '.png')
  widget.backgroundColor = Color.white()
  let note = 'open Scriptable to log in'
  if (Keychain.contains(USER)) {
    let out
    try { out = await fetchGarden(size) } catch (e) { out = { error: String(e) } }
    note = out.banned ? 'the garden gate is shut' : out.empty ? 'tap to plant ✿' : out.error || 'no garden yet'
  }
  // wallpaper piece (if see-through) with the garden painted on top, pixel for pixel
  const { w, h } = pixels(size)
  const canvas = new DrawContext()
  canvas.size = new Size(w, h)
  canvas.respectScreenScale = false
  canvas.opaque = false
  if (fm.fileExists(wall)) canvas.drawImageInRect(fm.readImage(wall), new Rect(0, 0, w, h))
  else {
    canvas.setFillColor(Color.white())
    canvas.fillRect(new Rect(0, 0, w, h))
  }
  if (fm.fileExists(PICTURE)) {
    canvas.drawImageInRect(fm.readImage(PICTURE), new Rect(0, 0, w, h))
    widget.backgroundImage = canvas.getImage()
  } else {
    if (fm.fileExists(wall)) widget.backgroundImage = canvas.getImage()
    const text = widget.addText(note)
    text.centerAlignText()
    text.font = Font.mediumSystemFont(12)
    text.textColor = fm.fileExists(wall) ? Color.white() : Color.black()
  }
  return widget
}

async function ask(title, options, message) {
  const a = new Alert()
  a.title = title
  if (message) a.message = message
  options.forEach(o => a.addAction(o))
  a.addCancelAction('Close')
  return a.presentSheet()
}
async function tell(title, message) {
  const a = new Alert()
  a.title = title
  a.message = message
  a.addAction('OK')
  await a.present()
}

async function logIn() {
  const a = new Alert()
  a.title = 'Your garden'
  a.message = 'Same name and password as the app. Saved in this iPhone’s keychain.'
  a.addTextField('name')
  a.addSecureTextField('password')
  a.addAction('Log in')
  a.addCancelAction('Cancel')
  if (await a.present() !== 0) return
  Keychain.set(USER, a.textFieldValue(0).trim())
  Keychain.set(PASS, a.textFieldValue(1))
  forget()
  const out = await fetchGarden('medium')
  if (out.error) {
    Keychain.remove(USER)
    Keychain.remove(PASS)
    return tell('That didn’t work', out.error)
  }
  await tell('You’re in ✿', 'Now add a Scriptable widget to your home screen and choose this script.')
}

// "See-through": the widget wears the matching piece of your wallpaper.
async function seeThrough() {
  await tell('First, a screenshot', 'Long-press your home screen, swipe to the empty page at the far right, and take a screenshot. Then pick it here.')
  const shot = await Photos.fromLibrary()
  const p = PHONES[shot.size.height]
  if (!p) return tell('Hmm', 'I don’t know this screen size yet. The widget will stay white.')
  const sizes = ['small', 'medium', 'large']
  const s = await ask('Widget size?', ['Small', 'Medium', 'Large'])
  if (s < 0) return
  const size = sizes[s]
  const spots = size === 'small' ? ['top left', 'top right', 'middle left', 'middle right', 'bottom left', 'bottom right']
    : size === 'medium' ? ['top', 'middle', 'bottom'] : ['top', 'bottom']
  const i = await ask('Where will it sit?', spots)
  if (i < 0) return
  const [row, side] = spots[i].split(' ')
  const x = side === 'right' ? p.right : p.left
  const y = size === 'large' && row === 'bottom' ? p.middle : p[row]
  const ctx = new DrawContext()
  ctx.size = new Size(size === 'small' ? p.small : p.medium, size === 'large' ? p.large : p.small)
  ctx.respectScreenScale = false
  ctx.drawImageAtPoint(shot, new Point(-x, -y))
  fm.writeImage(file('wall-' + size + '.png'), ctx.getImage())
  await tell('Done', 'Put a ' + size + ' widget in that spot.')
}

if (config.runsInWidget) {
  Script.setWidget(await build(config.widgetFamily || 'medium'))
} else {
  const choice = await ask('HabitGarden widget', ['Log in', 'Preview', 'Make it see-through', 'Back to white', 'Log out'])
  if (choice === 0) await logIn()
  if (choice === 1) {
    const s = await ask('Preview which size?', ['Small', 'Medium', 'Large'])
    if (s === 0) await (await build('small')).presentSmall()
    if (s === 1) await (await build('medium')).presentMedium()
    if (s === 2) await (await build('large')).presentLarge()
  }
  if (choice === 2) await seeThrough()
  if (choice === 3) ['small', 'medium', 'large'].forEach(s => drop(file('wall-' + s + '.png')))
  if (choice === 4) {
    if (Keychain.contains(USER)) { Keychain.remove(USER); Keychain.remove(PASS) }
    forget()
  }
}
Script.complete()
