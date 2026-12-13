// Đồng bộ danh sách điểm đón với backend/data/pickupPoints.ts.
const POINTS = {
  HAN: ['Nhà ga T1 - cửa ra khu vực đón', 'Nhà ga T2 - cửa ra khu vực đón'],
  SGN: ['Nhà ga T1 - cửa ra khu vực đón', 'Nhà ga T2 - cửa ra khu vực đón'],
  DAD: ['Nhà ga T1 - cửa ra khu vực đón', 'Nhà ga T2 - cửa ra khu vực đón'],
};

const GENERIC = ['Nhà ga hành khách - cửa ra khu vực đón'];

export const pickupPointsOf = (iata) => POINTS[(iata ?? '').toUpperCase()] ?? GENERIC;
