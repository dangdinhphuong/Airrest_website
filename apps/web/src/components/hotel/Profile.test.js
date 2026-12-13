import { describe, expect, it } from 'vitest';
import { shuttleAmenities } from './Profile';

describe('Profile: dịch vụ xe đưa đón', () => {
  it('bỏ tag xe cũ và ghi đúng tag miễn phí, có phí hoặc không cung cấp', () => {
    expect(shuttleAmenities(['WIFI', 'SHUTTLE'], 'free')).toEqual(['WIFI', 'SHUTTLE_FREE']);
    expect(shuttleAmenities(['WIFI', 'SHUTTLE_FREE'], 'paid')).toEqual(['WIFI', 'SHUTTLE_PAID']);
    expect(shuttleAmenities(['WIFI', 'SHUTTLE_PAID'], 'none')).toEqual(['WIFI']);
  });
});
