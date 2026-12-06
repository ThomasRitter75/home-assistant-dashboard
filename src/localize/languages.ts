// Registry of all bundled translations. Keys are Home Assistant language codes.
// To add a language: create languages/<code>.json with every key from en.json
// and register it here. `npm run check:i18n` verifies completeness
import ar from "./languages/ar.json";
import bg from "./languages/bg.json";
import cs from "./languages/cs.json";
import da from "./languages/da.json";
import de from "./languages/de.json";
import el from "./languages/el.json";
import en from "./languages/en.json";
import es from "./languages/es.json";
import fi from "./languages/fi.json";
import fr from "./languages/fr.json";
import hi from "./languages/hi.json";
import hu from "./languages/hu.json";
import id from "./languages/id.json";
import it from "./languages/it.json";
import ja from "./languages/ja.json";
import ko from "./languages/ko.json";
import nb from "./languages/nb.json";
import nl from "./languages/nl.json";
import pl from "./languages/pl.json";
import ptBR from "./languages/pt-BR.json";
import pt from "./languages/pt.json";
import ro from "./languages/ro.json";
import ru from "./languages/ru.json";
import sk from "./languages/sk.json";
import sv from "./languages/sv.json";
import tr from "./languages/tr.json";
import uk from "./languages/uk.json";
import vi from "./languages/vi.json";
import zhHans from "./languages/zh-Hans.json";
import zhHant from "./languages/zh-Hant.json";

export type Translations = Partial<Record<keyof typeof en, string>>;

export const languages: Record<string, Translations> = {
    ar,
    bg,
    cs,
    da,
    de,
    el,
    en,
    es,
    fi,
    fr,
    hi,
    hu,
    id,
    it,
    ja,
    ko,
    nb,
    nl,
    pl,
    pt,
    "pt-BR": ptBR,
    ro,
    ru,
    sk,
    sv,
    tr,
    uk,
    vi,
    "zh-Hans": zhHans,
    "zh-Hant": zhHant,
};
