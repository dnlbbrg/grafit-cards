// The only file that defines elements and writes window.customCards / window.customStrategies. Each tag is defined
// once (guarded), the picker entries are added once and in the language of the page.
const REGISTER_URL = 'https://github.com/dnlbbrg/grafit-cards';
const REGISTER_ELEMENTS = [
  ['grafit-card', GrafitCard], ['grafit-room', GrafitRoom], ['grafit-key', GrafitKey],
  ['grafit-glance', GrafitGlance], ['grafit-media', GrafitMedia], ['grafit-cameras', GrafitCameras], ['grafit-columns', GrafitColumns], ['grafit-strategy-editor', GrafitStrategyEditor], ['grafit-form-editor', GrafitFormEditor],
  ['ll-strategy-dashboard-grafit', GrafitDashboardStrategy], ['ll-strategy-view-grafit', GrafitViewStrategy],
  ['ll-strategy-section-grafit-room', GrafitRoomSectionStrategy],
  ['grafit-arrange-bar', GrafitArrangeBar], ['grafit-setup-dialog', GrafitSetupDialog],
];
for (const [tag, cls] of REGISTER_ELEMENTS) if (!customElements.get(tag)) customElements.define(tag, cls);

window.customCards = window.customCards || [];
const lng = uiLang();
for (const [type, name, description] of [
  ['grafit-card', t('picker.home.name', undefined, lng), t('picker.home.description', undefined, lng)],
  ['grafit-room', t('picker.room.name', undefined, lng), t('picker.room.description', undefined, lng)],
  ['grafit-key', t('picker.key.name', undefined, lng), t('picker.key.description', undefined, lng)],
  ['grafit-glance', t('picker.glance.name', undefined, lng), t('picker.glance.description', undefined, lng)],
  ['grafit-media', t('picker.media.name', undefined, lng), t('picker.media.description', undefined, lng)],
]) if (!window.customCards.some(c => c.type === type)) window.customCards.push({ type, name, description, preview: true, documentationURL: REGISTER_URL });
strategyRegister(window);
