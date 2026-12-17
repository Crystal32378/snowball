import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSnowSystem,
  injectDragImpulse,
  injectShakeBurst,
  resetSnowToRest,
  stepSnowSystem,
} from './snowPhysics';

test('snow system starts completely settled as dots when idle', () => {
  const sys = createSnowSystem(120, 42);
  assert.equal(sys.particles.length, 120);
  assert.equal(sys.updraftEnergy, 0);
  assert.ok(sys.particles.every((p) => p.settled && p.starMorph === 0));
});

test('shaking/dragging launches snow motes upward and morphs them into glimmering stars at the top before descending', () => {
  const sys = createSnowSystem(120, 42);
  injectShakeBurst(sys, 1.0);

  // Immediately after burst, particles have strong upward velocity (vy < 0)
  const risingCount = sys.particles.filter((p) => p.vy < -0.2).length;
  assert.ok(risingCount > 90, `expected >90 rising motes, got ${risingCount}`);

  // Advance ~1.1s so motes rise into the upper dome and morph into stars & glimmer
  let sawStarMorph = false;
  let sawStarGlow = false;
  for (let i = 0; i < 80; i++) {
    stepSnowSystem(sys, 1 / 60, 0, true);
    if (sys.particles.some((p) => p.starMorph > 0.55)) sawStarMorph = true;
    if (sys.particles.some((p) => p.starGlow > 0.45)) sawStarGlow = true;
    for (const p of sys.particles) {
      const r = Math.hypot(p.x, p.y);
      assert.ok(r <= 0.94 + 1e-6, `particle escaped globe boundary: r=${r}`);
    }
  }
  assert.ok(sawStarMorph, 'expected rising motes to morph into stars near dome top');
  assert.ok(sawStarGlow, 'expected stars near top to softly glimmer');

  // Now simulate settling phase -> particles drift back down as snow dots and settle
  for (let i = 0; i < 500; i++) {
    stepSnowSystem(sys, 1 / 60, 1.0, false);
  }
  const settledDots = sys.particles.filter((p) => p.settled && p.starMorph === 0).length;
  assert.ok(settledDots > 95, `expected most particles back as settled snow dots, got ${settledDots}/120`);
});

test('dragging across the snow globe lifts nearby snow upward', () => {
  const sys = createSnowSystem(100, 99);
  injectDragImpulse(sys, 0.08, -0.05, 0.0, 0.4);
  assert.ok(sys.updraftEnergy > 0.2);
  const awakeCount = sys.particles.filter((p) => !p.settled && p.vy < 0).length;
  assert.ok(awakeCount > 15, `expected >15 upward-lifted motes, got ${awakeCount}`);

  resetSnowToRest(sys);
  assert.ok(sys.particles.every((p) => p.settled && p.starMorph === 0));
});

test('clear-for-lights quiets updraft and sky-star-snow spawns descending upper-sky stars', () => {
  const sys = createSnowSystem(100, 77);
  injectShakeBurst(sys, 1.0);
  assert.ok(sys.updraftEnergy > 0.5);

  stepSnowSystem(sys, 1 / 60, 0.8, true, 'clear-for-lights');
  assert.equal(sys.updraftEnergy, 0);
  assert.ok(sys.particles.every((p) => p.liftCharge === 0));

  stepSnowSystem(sys, 1 / 60, 0, true, 'sky-star-snow');
  const skyStars = sys.particles.filter((p) => !p.settled && p.y < -0.2 && p.starMorph > 0.5 && p.vy > 0);
  assert.ok(skyStars.length >= 30, `expected descending sky stars, got ${skyStars.length}`);

  // Let those sky stars drift downward and verify their starMorph softens toward snow dots
  for (let i = 0; i < 180; i++) {
    stepSnowSystem(sys, 1 / 60, 0, true, 'sky-star-snow');
  }
  const loweredSnow = sys.particles.filter((p) => !p.settled && p.y > 0.05 && p.starMorph < 0.35);
  assert.ok(loweredSnow.length > 0, 'expected descending sky stars to morph into snowflakes mid-air');
});
