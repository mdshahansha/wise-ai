/* eslint-env jest */
/* Native modules are not available under Jest; use the libraries' official mocks. */
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
