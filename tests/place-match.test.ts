import test from 'node:test';
import assert from 'node:assert/strict';
import { matchPlaces, normalise } from '../src/lib/place-match';

const places = [
  { id: '1', name: 'Kathmandu', points: ['New Bus Park', 'Kalanki'] },
  { id: '2', name: 'Pokhara', points: ['Prithvi Chowk'] },
  { id: '3', name: 'Butwal', points: [] },
  { id: '4', name: 'Thulo Pokhari' },
  { id: '5', name: 'Bhaktapur' },
];
const names = (typed: string, exclude = '') => matchPlaces(places, typed, exclude).map((h) => h.name);

test('names that start with the text come first, then any word, then text inside a name', () => {
  assert.deepEqual(names('pok'), ['Pokhara', 'Thulo Pokhari']);
  assert.deepEqual(names('KATH'), ['Kathmandu']);
  assert.deepEqual(names('ndu'), ['Kathmandu']);
});

test('a pickup point leads to its city', () => {
  assert.deepEqual(matchPlaces(places, 'new bus'), [{ name: 'Kathmandu', via: 'New Bus Park' }]);
  assert.deepEqual(matchPlaces(places, 'prithvi'), [{ name: 'Pokhara', via: 'Prithvi Chowk' }]);
});

test('small spelling slips still find the place', () => {
  assert.ok(names('kathmadu').includes('Kathmandu'));
  assert.ok(names('pokara').includes('Pokhara'));
  assert.ok(names('butwl').includes('Butwal'));
  assert.deepEqual(names('zz'), []);
});

test('nothing typed lists every place; the other field is left out', () => {
  assert.equal(names('').length, 5);
  assert.ok(!names('', 'Kathmandu').includes('Kathmandu'));
  assert.equal(normalise('  Kathmāndu, '), 'kathmandu');
});
