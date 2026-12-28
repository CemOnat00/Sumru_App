// react-native-maps taklidinin çağrı kayıtları (bkz. setup.ts); testler buradan okur.
export const mapMock = {
  animateToRegion: jest.fn(),
  getMapBoundaries: jest.fn(),
  fitToCoordinates: jest.fn(),
};
