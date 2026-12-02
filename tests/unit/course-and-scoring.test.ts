import { describe, expect, it } from 'vitest';
import { allowedKeys, validateCourse } from '../../src/domain/course/course';
import { SHIFT_KEY } from '../../src/domain/course/types';
import { locateChar } from '../../src/domain/layout/types';
import { speedAnimal, starsFor } from '../../src/domain/scoring/scoring';
import { course, layout } from '../helpers';

describe('Kursdatei', () => {
  it('ist gültig', () => {
    expect(validateCourse(course)).toEqual([]);
  });

  it('sammelt Tasten kumulativ', () => {
    expect([...allowedKeys(course, 0)].sort()).toEqual([' ', 'f', 'j']);
    expect(allowedKeys(course, 3).has('ö')).toBe(true);
    expect(allowedKeys(course, 3).has('e')).toBe(false);
  });

  it('kennt für jede Kurstaste die Taste im Layout', () => {
    for (const world of course.worlds) {
      for (const lesson of world.lessons) {
        for (const key of lesson.newKeys) {
          if (key !== SHIFT_KEY) expect(locateChar(layout, key), key).toBeDefined();
        }
      }
    }
  });

  it('ordnet das deutsche Z der physischen Y-Taste zu', () => {
    expect(locateChar(layout, 'z')?.key.code).toBe('KeyY');
    expect(locateChar(layout, 'Ä')?.level).toBe('shift');
  });
});

describe('Bewertung', () => {
  const rules = course.stars;
  it('vergibt Sterne nach Genauigkeit und Tempo', () => {
    expect(starsFor(0.89, 100, 30, rules)).toBe(0);
    expect(starsFor(0.9, 5, 30, rules)).toBe(1);
    expect(starsFor(0.96, 30, 30, rules)).toBe(2);
    expect(starsFor(0.96, 29, 30, rules)).toBe(1);
    expect(starsFor(0.99, 38, 30, rules)).toBe(3);
    expect(starsFor(0.99, 37, 30, rules)).toBe(2);
  });

  it('übersetzt Tempo in Tiere', () => {
    expect(speedAnimal(10).id).toBe('snail');
    expect(speedAnimal(40).id).toBe('turtle');
    expect(speedAnimal(200).id).toBe('cheetah');
  });
});
