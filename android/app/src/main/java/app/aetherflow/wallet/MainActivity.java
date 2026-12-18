package app.aetherflow.wallet;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AutoAccountingPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
