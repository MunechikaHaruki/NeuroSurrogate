import { expect, test } from 'bun:test';
import { levelsOf } from './learner.ts';

test('the encoder grid names its gates by position in the group, and a learner without one (PCA) has no levels', () => {
  const plane = {
    planes: [
      {
        x: 'N',
        y: 'H',
        xs: [0, 1],
        ys: [0, 1],
        latents: [
          {
            latent: 'z1',
            values: [
              [0, 1],
              [1, null],
            ],
          },
        ],
      },
    ],
  };
  expect(levelsOf(plane, ['H', 'N'])).toEqual([
    {
      x: 1,
      y: 0,
      xs: [0, 1],
      ys: [0, 1],
      latents: [
        {
          latent: 'z1',
          values: [
            [0, 1],
            [1, null],
          ],
        },
      ],
    },
  ]);
  expect(levelsOf(null, ['H', 'N'])).toEqual([]);
});
