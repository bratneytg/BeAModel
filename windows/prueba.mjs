/** Abre el panel instalado con el Edge de Windows y recorre el alta, como haría una persona. */
import { chromium } from 'playwright-core';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const data = join(process.env.LOCALAPPDATA, 'BeAModel', 'data'), code = readFileSync(join(data, 'codigo-inicial.txt'), 'utf8').trim(), exe = join(process.env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe');
const b = await chromium.launch({ executablePath: exe, args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage(); p.setDefaultTimeout(240_000); const bad = []; p.on('pageerror', (e) => bad.push(e.message));
await p.goto('http://127.0.0.1:8770/#codigo=' + code); await p.waitForSelector('form'); if (await p.getByLabel('Código del servidor').count()) throw new Error('no debería pedir el código');
await p.getByLabel('Usuario').fill('prueba'); await p.getByLabel('Contraseña').fill('cuatro palabras sueltas'); await p.click('button[type=submit]'); await p.click('text=Probar con una persona inventada'); await p.waitForSelector('.viewport canvas'); await p.reload(); await p.waitForSelector('.viewport canvas'); console.log('Cuenta, avatar y sesión recordada: bien');
await p.goto('http://127.0.0.1:8770/#/sesion'); await p.click('.tabs button:has-text("Motor")'); await p.click('.chip:has-text("Borrador")'); await p.click('.chip:has-text("1024")'); await p.click('[aria-label="Menos fotos"]'); await p.click('.fire .btn-main'); await p.waitForSelector('.cell .open'); console.log('Foto: bien');
await p.click('button:has-text("Hacer vídeo")'); await p.waitForSelector('.picks button'); await p.waitForTimeout(1500); await p.click('.chip:has-text("720p")'); await p.click('.maker .btn-main'); await p.waitForSelector('video'); console.log('Vídeo: bien'); await b.close(); if (bad.length) throw new Error(bad.join('\n')); if (existsSync(join(data, 'codigo-inicial.txt'))) throw new Error('el código sigue ahí');
