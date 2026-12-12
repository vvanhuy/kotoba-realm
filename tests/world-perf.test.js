import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DRAW_CALL_BUDGET,
  estimateVillageDrawCalls,
  planMaterialBuckets,
} from '../js/world/world-math.js';

test('planMaterialBuckets groups static meshes by material key and shadow flags while merging all outlines', () => {
  const entries = [
    { materialKey: 'toon:#f3e8d2', castShadow: true, receiveShadow: true, isOutline: false },
    { materialKey: 'toon:#f3e8d2', castShadow: true, receiveShadow: true, isOutline: false },
    { materialKey: 'toon:#b83b45', castShadow: true, receiveShadow: false, isOutline: false },
    { materialKey: 'toon:#94a3b8', castShadow: false, receiveShadow: true, isOutline: false },
    { materialKey: 'toon:#94a3b8', castShadow: false, receiveShadow: true, isOutline: false },
    { materialKey: 'outline', castShadow: false, receiveShadow: false, isOutline: true },
    { materialKey: 'outline', castShadow: false, receiveShadow: false, isOutline: true },
    { materialKey: 'outline', castShadow: false, receiveShadow: false, isOutline: true },
  ];

  const plan = planMaterialBuckets(entries);
  assert.equal(plan.inputMeshCount, 8);
  assert.equal(plan.mergedDrawCalls, 4);
  assert.ok(plan.reductionRatio >= 0.5);
});

test('estimateVillageDrawCalls confirms batched static + instanced village stays strictly below 200 draw calls', () => {
  assert.equal(DRAW_CALL_BUDGET, 200);
  const est = estimateVillageDrawCalls({
    staticMergedBuckets: 24,
    staticShadowBuckets: 12,
    instancedGroups: 15,
    dynamicActorsAndUi: 95,
    dynamicShadowCasters: 24,
  });
  assert.equal(est.totalDrawCalls, 170);
  assert.equal(est.withinBudget, true);
  assert.ok(est.totalDrawCalls < DRAW_CALL_BUDGET);

  const over = estimateVillageDrawCalls({
    staticMergedBuckets: 300,
    staticShadowBuckets: 100,
    instancedGroups: 50,
    dynamicActorsAndUi: 107,
    dynamicShadowCasters: 0,
  });
  assert.equal(over.withinBudget, false);
});
