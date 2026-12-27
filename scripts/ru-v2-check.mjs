import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';

const base = process.env.PREVIEW_URL || 'http://127.0.0.1:3000';
await fs.mkdir('artifacts', { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1512, height: 940 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });

await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(6000);
console.log('TITLE', await page.title());
console.log('CHIPS', await page.locator('.chip').count(), await page.locator('.chip').allInnerTexts());
console.log('LEAFLET', await page.locator('.leaflet-container').count());
console.log('DRONES', await page.locator('.drone-icon').count());
console.log('FLAMES', await page.locator('.flame-icon').count());
console.log('ORIGIN_LINES', await page.locator('.origin-line').count());
console.log('EXPLOSION_PULSE', await page.locator('.explosion-pulse').count());
console.log('DISTANCE_HUD', await page.locator('.distance-hud').count());
console.log('EVENT_CARDS', await page.locator('.event-card').count());
console.log('DESTROYED_CARDS', await page.locator('.event-card.destroyed').count());

// Region chip -> flyTo + filter
await page.locator('.chip', { hasText: 'Ростов-на-Дону' }).click();
await page.waitForTimeout(1800);
console.log('REGION_PLATE', (await page.locator('.region-plate').innerText()).trim());
console.log('FILTERED_CARDS', await page.locator('.event-card').count());
await page.locator('.chip-all').click();
await page.waitForTimeout(1500);
console.log('RESET_PLATE', await page.locator('.region-plate').count());

// Drone detail popup
await page.locator('.event-card').first().click();
await page.waitForTimeout(500);
console.log('DETAIL_ORIGIN', await page.locator('.origin-meta').count(), await page.locator('.detail-sources .source-chip').count());

// Destroyed filter in feed
await page.locator('.destroyed-tab').click();
await page.waitForTimeout(400);
console.log('DESTROYED_FILTER_CARDS', await page.locator('.event-card').count());
await page.locator('.destroyed-tab').click();

// Region picker
await page.locator('.region-button').click();
await page.waitForTimeout(500);
console.log('PICKER_GROUPS', await page.locator('.picker-list h3').count(), 'ITEMS', await page.locator('.picker-item').count(), 'FIRE', await page.locator('.picker-item .fire').count());
await page.locator('.picker-search input').fill('смолен');
await page.waitForTimeout(300);
console.log('PICKER_SEARCH', await page.locator('.picker-item').count());
await page.locator('.picker-item').first().click();
await page.waitForTimeout(1600);
console.log('AFTER_PICK_PLATE', (await page.locator('.region-plate').innerText()).trim());
await page.locator('.region-plate button').click();

// Sources + watchdog + consistency
await page.locator('.top-nav button', { hasText: 'Источники' }).click();
await page.waitForTimeout(600);
console.log('SOURCE_ROWS', await page.locator('.source-row').count(), 'CONSISTENCY', await page.locator('.consistency').count(), 'WD_CARDS', await page.locator('.watchdog-card').count());
await page.keyboard.press('Escape');

// Updates / GitHub token screen
await page.locator('.top-nav button', { hasText: 'Обновления' }).click();
await page.waitForTimeout(600);
console.log('UPDATES_FIELDS', await page.locator('.updates-grid input').count());
await page.locator('.updates-grid button', { hasText: 'Как получить токен' }).click();
console.log('HELP_STEPS', await page.locator('.help-steps li').count());
await page.locator('.updates-actions button', { hasText: 'Проверить обновления' }).click();
await page.waitForTimeout(900);
console.log('UPDATES_ERROR', (await page.locator('.updates-grid .notice.red').count()) > 0 ? (await page.locator('.updates-grid .notice.red').innerText()).slice(0, 80) : 'none');
await page.keyboard.press('Escape');

// Settings: provider, 3D, animation
await page.locator('.avatar').click();
await page.waitForTimeout(500);
console.log('SETTINGS_TOGGLES', await page.locator('.toggle').count(), 'SELECTS', await page.locator('.settings-section select').count());
await page.locator('.settings-section select').first().selectOption('osm');
await page.keyboard.press('Escape');
await page.waitForTimeout(1200);

// 3D mode
await page.locator('.mode-toggle').click();
await page.waitForTimeout(3500);
console.log('GL_CANVAS', await page.locator('.maplibregl-canvas').count(), 'MODE_BUTTON', (await page.locator('.mode-toggle').innerText()).trim());
await page.locator('.mode-toggle').click();
await page.waitForTimeout(1500);
console.log('BACK_TO_2D', await page.locator('.leaflet-container').count());

await page.screenshot({ path: 'artifacts/ru-v2-desktop.png' });

// Analytics view
await page.locator('.top-nav button', { hasText: 'Аналитика' }).click();
await page.waitForTimeout(700);
console.log('ANALYTICS_BARS', await page.locator('.bar-column').count(), 'WD_PANEL', await page.locator('.wd-card').count());
await page.locator('.top-nav button', { hasText: 'Мониторинг' }).click();

// Language switch
await page.locator('.topbar-right .lang-select').selectOption('en');
await page.waitForTimeout(400);
console.log('EN', (await page.locator('h1').innerText()).trim());
await page.locator('.topbar-right .lang-select').selectOption('uk');
await page.waitForTimeout(400);
console.log('UK', (await page.locator('h1').innerText()).trim());
await page.locator('.topbar-right .lang-select').selectOption('ru');

// Mobile
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(900);
console.log('MOBILE_OVERFLOW', await page.evaluate(() => document.documentElement.scrollWidth > innerWidth));
await page.screenshot({ path: 'artifacts/ru-v2-mobile.png', fullPage: false });
console.log('ERRORS', JSON.stringify(errors.slice(0, 6)));
await browser.close();
