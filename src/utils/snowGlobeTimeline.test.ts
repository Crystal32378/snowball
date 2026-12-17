import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHORUS_START_SEC,
  DOOR_OPEN_START_SEC,
  OMNI_VIDEO_END_SEC,
  SETTLE_START_SEC,
  SNOW_CLEAR_PREP_SEC,
  TOTAL_DURATION_SEC,
  getAirborneSnowOpacity,
  getCardStage,
  getSceneLayerState,
  getSettlingFactor,
  getSnowPhase,
} from './snowGlobeTimeline';

test('card stage transitions follow the 45-second narrative', () => {
  assert.equal(getCardStage(0, false), 'idle');
  assert.equal(getCardStage(15, false), 'idle');
  assert.equal(getCardStage(0, true), 'intro');
  assert.equal(getCardStage(CHORUS_START_SEC - 0.1, true), 'intro');
  assert.equal(getCardStage(CHORUS_START_SEC, true), 'chorus-lights');
  assert.equal(getCardStage(OMNI_VIDEO_END_SEC - 0.1, true), 'chorus-lights');
  assert.equal(getCardStage(OMNI_VIDEO_END_SEC, true), 'chorus-lit');
  assert.equal(getCardStage(SETTLE_START_SEC, true), 'settling');
  assert.equal(getCardStage(TOTAL_DURATION_SEC, true), 'ended');
});

test('snow phases clear view during window lighting and release sky stars afterward', () => {
  assert.equal(getSnowPhase(0, false), 'idle');
  assert.equal(getSnowPhase(5, true), 'bottom-up');
  assert.equal(getSnowPhase(SNOW_CLEAR_PREP_SEC, true), 'clear-for-lights');
  assert.equal(getSnowPhase(CHORUS_START_SEC + 1, true), 'clear-for-lights');
  assert.equal(getSnowPhase(OMNI_VIDEO_END_SEC, true), 'sky-star-snow');
  assert.equal(getSnowPhase(25, true), 'sky-star-snow');
  assert.equal(getSnowPhase(SETTLE_START_SEC, true), 'settling');

  assert.equal(getAirborneSnowOpacity(5, true), 1);
  assert.equal(getAirborneSnowOpacity(CHORUS_START_SEC + 1.5, true), 0);
  assert.equal(getAirborneSnowOpacity(OMNI_VIDEO_END_SEC + 1, true), 1);
});

test('chorus lights video and last-5s door-open video activate in their exact windows', () => {
  const intro = getSceneLayerState(5, true);
  assert.equal(intro.showDarkBase, true);
  assert.equal(intro.lightsVideoOpacity, 0);
  assert.equal(intro.doorVideoOpacity, 0);

  const midChorus = getSceneLayerState(CHORUS_START_SEC + 2, true);
  assert.equal(midChorus.lightsVideoOpacity, 1);
  assert.equal(midChorus.doorVideoOpacity, 0);

  const litHold = getSceneLayerState(25, true);
  assert.equal(litHold.lightsVideoOpacity, 0);
  assert.equal(litHold.litOpacity, 1);
  assert.equal(litHold.doorVideoOpacity, 0);

  const doorOpening = getSceneLayerState(DOOR_OPEN_START_SEC + 2, true);
  assert.equal(doorOpening.doorVideoOpacity, 1);
  assert.equal(doorOpening.doorOpenOpacity, 0);

  const ended = getSceneLayerState(TOTAL_DURATION_SEC, true);
  assert.equal(ended.doorVideoOpacity, 0);
  assert.equal(ended.doorOpenOpacity, 1);
});

test('snow settles cleanly in final seconds', () => {
  assert.equal(getSettlingFactor(10, false), 1);
  assert.equal(getSettlingFactor(20, true), 0);
  assert.ok(getSettlingFactor(42, true) > 0.3);
  assert.equal(getSettlingFactor(45, true), 1);
});
