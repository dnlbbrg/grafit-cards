// One source for the editor design audit: the unit and browser tests and the screenshot setup script's `editorAudit`
// run this same function. It runs inside the page through page.evaluate, so it is self-contained
// (no outer names): `(${collectEditorAudit})(document, scope)`.
//
// root: a document or shadow root. scope: a tag name; when given, only what sits below an element of that tag counts
// (the strategy editor, a card editor), otherwise the whole page, with `ha-button` counted only inside Grafit tags.
// Every count must be 0 on a finished editor:
//   checkboxes         visible native input[type=checkbox], in any shadow root
//   summaryMarkers     summary that still draws a disclosure triangle (display list-item and a list-style-type other than none)
//   underlinedButtons  buttons whose text is underlined
//   pillButtons        buttons with a visible border and a radius of 14 px or more
//   clearIcons         visible clear icon of an ha-select (V4: hidden when the select is required)
//   sameTitleSub       list rows whose secondary line repeats the title (a row is `.li`, text cell first, title then secondary)
//   entitaet           text, placeholder or label that reads "Entität" (never shown to a viewer). Text inside a list row
//                      (`.li`) is user data (entity names such as "Inaktive Entitäten erkannt") and does not count
//   haButtons          shown `ha-button` that Grafit itself renders (HA's button changes shape between versions, V5)
// Inside the shadow root of an HA element (ha-icon-button, ha-input, ha-picker-field) buttons and ha-button are HA's own
// internals and do not count, and the input inside an `ha-switch` is the switch, not a checkbox.
// A grafit-* element resets that flag, so an editor nested in HA's own shadow roots (dialog, hui-*) is still checked.
// found: optional object; when given, each count also gets an array of short paths of the offending elements.
export function collectEditorAudit(root, scope, found) {
  const out = { checkboxes: 0, summaryMarkers: 0, underlinedButtons: 0, pillButtons: 0, clearIcons: 0, sameTitleSub: 0, entitaet: 0, haButtons: 0 }
  const shown = e => e.getClientRects().length > 0
  const text = e => (e.textContent || '').replace(/\s+/g, ' ').trim()
  const path = e => { const p = []; for (let n = e; n && n.nodeType === 1 && p.length < 6; n = n.parentElement || (n.parentNode && n.parentNode.host)) p.unshift(n.localName + (n.classList && n.classList.length ? '.' + [...n.classList].join('.') : '')); return p.join(' > ') + ' "' + text(e).slice(0, 40) + '"' }
  const add = (k, e) => { out[k]++; if (found) (found[k] = found[k] || []).push(path(e)) }
  const walk = (r, inScope, inGrafit, inSelect, inHa, inSwitch) => {
    for (const e of r.querySelectorAll('*')) {
      const on = inScope || !scope || e.localName === scope
      const g = inGrafit || /^grafit-/.test(e.localName)
      const sel = inSelect || !!e.closest('ha-select')
      if (on) {
        const cs = e.ownerDocument.defaultView.getComputedStyle(e)
        if (e.localName === 'input' && e.type === 'checkbox' && !inSwitch && shown(e)) add('checkboxes', e)
        if (e.localName === 'summary' && shown(e) && cs.display === 'list-item' && cs.listStyleType !== 'none') add('summaryMarkers', e)
        if (e.matches('button, [role=button]') && !inHa && shown(e)) {
          if (/underline/.test((cs.textDecorationLine || '') + ' ' + (cs.textDecoration || ''))) add('underlinedButtons', e)
          const bordered = parseFloat(cs.borderTopWidth) > 0 && !/^(none|hidden)$/.test(cs.borderTopStyle || 'none')
          if (bordered && Math.max(parseFloat(cs.borderTopLeftRadius) || 0, parseFloat(cs.borderRadius) || 0) >= 14) add('pillButtons', e)
        }
        if (sel && e.matches('ha-icon-button[label="clear"], [data-clear]') && shown(e)) add('clearIcons', e)
        if (e.localName === 'ha-button' && g && !inHa && shown(e)) add('haButtons', e)
        if (e.matches('.li') && shown(e)) {
          const cell = e.firstElementChild, t = cell && cell.children[0], s = cell && cell.children[1]
          if (t && s && text(t) && text(t) === text(s)) add('sameTitleSub', e)
        }
        const ph = e.getAttribute('placeholder') || e.placeholder
        if (typeof ph === 'string' && /Entität/.test(ph) && shown(e)) add('entitaet', e)
        if (!/^(script|style)$/.test(e.localName) && shown(e) && !e.closest('.li')) {
          for (const n of e.childNodes) if (n.nodeType === 3 && /Entität/.test(n.nodeValue)) add('entitaet', e)
        }
      }
      if (e.shadowRoot) walk(e.shadowRoot, on, g, sel, !/^grafit-/.test(e.localName), inSwitch || e.localName === 'ha-switch')
    }
  }
  walk(root, false, false, false, false, false)
  return out
}
