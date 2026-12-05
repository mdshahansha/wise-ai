import { AppRegistry } from 'react-native';
import App from '../App';

// react-native-web ignores I18nManager.forceRTL. Apply the saved language's direction to the page,
// the way React Native applies it at start-up on a phone (the app restarts after a direction change).
const lang = localStorage.getItem('flatmate.prefs:language');
document.documentElement.dir = lang === 'ar' || lang === 'ur' ? 'rtl' : 'ltr';

AppRegistry.registerComponent('FlatMate', () => App);
AppRegistry.runApplication('FlatMate', { rootTag: document.getElementById('root') });
