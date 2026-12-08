package com.dawoer.npullm;

import java.util.Locale;

/** Android updates the process locale when the app language changes. */
public final class UiLanguage {
    private UiLanguage() {}

    public static String text(String original, String spanish) {
        return "es".equals(Locale.getDefault().getLanguage()) ? spanish : original;
    }

    public static String text(String chinese, String spanish, String english, String traditional) {
        Locale locale = Locale.getDefault();
        switch (locale.getLanguage()) {
            case "es": return spanish;
            case "zh":
                String script = locale.getScript();
                boolean hant = "Hant".equals(script) || (script.isEmpty()
                        && java.util.Arrays.asList("TW", "HK", "MO").contains(locale.getCountry()));
                return hant ? traditional : chinese;
            default: return english;
        }
    }
}
