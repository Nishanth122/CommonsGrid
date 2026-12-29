package org.commonsgrid.app;

import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Disable Chrome DevTools / WebView inspection in production release APKs
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
    }
}
