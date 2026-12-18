import { expect, test } from "@odoo/hoot";
import { DesignHistory } from "@auth_branding/js/auth_branding_studio";

test("history coalesces a color drag and ignores a return to the original value", () => {
    const history = new DesignHistory();
    history.capture({ color: "#000000" });
    history.capture({ color: "#111111" });
    history.capture({ color: "#222222" });
    expect(history.past.length).toBe(1);
    expect(history.past[0].before.color).toBe("#000000");
    history.capture({ color: "#000000" });
    expect(history.past.length).toBe(0);
});

test("multi-field history is bounded and resets on discard", () => {
    const history = new DesignHistory();
    for (let n = 0; n < 50; n++) {
        history.capture({ title: String(n), radius: n, unchanged: true });
    }
    expect(history.past.length).toBe(40);
    expect(history.past.at(-1).before).toEqual({ title: "48", radius: 48 });
    history.capture({ title: "saved", radius: 10 }, true);
    expect(history.past.length).toBe(0);
});
