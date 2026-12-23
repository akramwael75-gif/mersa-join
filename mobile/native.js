// Small things that make Marsa behave like a phone app. Does nothing in a normal browser.
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Share } from '@capacitor/share';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
if (Capacitor.isNativePlatform()) {
  window.marsaShare = (d) => Share.share(d);
  StatusBar.setStyle({ style: Style.Light }).catch(() => {});
  // Android back button: close what is open, then go back, then leave
  App.addListener('backButton', () => {
    const modal = document.getElementById('modal');
    if (modal?.innerHTML) { modal.innerHTML = ''; return; }
    if (location.hash && !['#/', '#'].includes(location.hash)) history.back(); else App.exitApp();
  });
  const ready = () => SplashScreen.hide({ fadeOutDuration: 250 }).catch(() => {});
  if (document.readyState === 'complete') ready(); else addEventListener('load', ready);
  setTimeout(ready, 4000);
}
