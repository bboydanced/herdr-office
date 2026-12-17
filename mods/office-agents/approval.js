// Shared by Boss and Swarm. Only the selected waiting terminal is polled.
import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { hc, terminals } from "herdr";
import { parsePrompt, screenLines } from "./prompts.js";
import { officeIcon } from "./icons.js";

function waiting(address) {
  return terminals().some(t => t.address === address && t.state === "live" && t.status === "blocked");
}

async function read(address) {
  // History can contain a previous approval. Only read the current screen.
  const r = await hc(["read", address, "--json"]);
  if (r.code !== 0) throw new Error("Cannot read terminal");
  const lines = screenLines(JSON.parse(r.stdout)?.text, Infinity, Infinity);
  if (!lines.length) throw new Error("Empty screen");
  return lines.join("\n");
}

export class Approval {
  constructor(onFocus = () => {}) {
    this.focused = false;
    this.input = InputState.new({ placeholder: "Text reply…" });
    this.input.on("focus", (_e, cx) => { this.focused = true; onFocus(true); cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.focused = false; onFocus(false); cx.notify(); });
    this.input.on("submit", (_e, cx) => this.send(this.current, null, cx));
  }

  // Pin by address, not list position: another agent might finish first.
  select(items, addressOf) {
    const index = Math.max(0, items.findIndex(item => addressOf(item) === this.current?.address));
    const address = items.length ? addressOf(items[index]) : null;
    if (address !== this.current?.address) this.reset(address);
    this.addresses = items.map(addressOf);
    this.index = index;
    return items[index];
  }

  reset(address, screen = "") {
    this.current = { address, screen, ...parsePrompt(screen.split("\n")) };
    this.input.set_value("");
    if (this.focused) this.input.blur();
  }

  poll(cx) {
    const card = this.current;
    if (!card?.address || this.busy || this.sending) return;
    if (!waiting(card.address)) {
      if (!card.unavailable) {
        this.reset(card.address);
        this.current.unavailable = true;
        cx.notify();
      }
      return;
    }
    this.busy = true;
    cx.spawn(async cx => {
      let screen = "";
      try { screen = await read(card.address); } catch {}
      this.busy = false;
      if (card !== this.current || this.sending) return;
      if (screen !== card.screen || card.unavailable || (!screen && !card.error)) {
        this.reset(card.address, screen);
        if (!screen) this.current.error = "Could not read the prompt. Retrying…";
        cx.notify();
      }
    });
  }

  send(card, key, cx) {
    const text = this.input.value();
    if (!card?.screen || card !== this.current || card.sent || this.sending || (!key && !text.trim())) return;
    this.sending = true;
    card.error = null;
    cx.notify();
    cx.spawn(async cx => {
      try {
        const screen = await read(card.address);
        if (card !== this.current) return;
        if (!waiting(card.address) || screen !== card.screen) {
          this.reset(card.address);
          this.current.error = "Prompt changed. Nothing sent.";
          return;
        }
        const r = await hc(key ? ["keys", card.address, key] : ["send", card.address, "--force", "--", text]);
        if (r.code !== 0) throw new Error("Send failed");
        card.sent = true;
        if (card === this.current) {
          if (this.focused) this.input.blur();
          if (!key) this.input.set_value("");
        }
      } catch {
        card.error = "Could not confirm delivery. Inspect before retrying.";
      } finally {
        this.sending = false;
        cx.notify();
        if (card.sent) cx.timer.after(250, cx => {
          // Some menus only highlight a choice; Enter still needs to be available.
          if (this.current === card && key) card.sent = false;
          this.poll(cx);
          cx.notify();
        });
      }
    });
  }

  body(c, mono = "monospace") {
    const card = this.current;
    const fade = { duration: 140, easing: "ease-out" };
    const active = Boolean(card.screen) && !card.sent && !this.sending;
    const g = c.glass;
    const accent = g ? "#d6caff" : c.accent;
    const tint = `${accent.slice(0, 7)}22`;
    const statusColor = g && card.error ? "#ffaca4" : accent;
    // Wrap whole groups, never a bare count or just one key from a pair.
    const group = id => h_flex().id(`ask-${id}`).flex_none().items_center().gap(g ? 4 : 2)
      .when(!g, el => el.rounded(7).bg(c.bg).border(1).border_color(c.border));
    const button = (id, icon, tip, click, label = "", enabled = true) => h_flex().id(`ask-${id}`)
      .h(26).flex_none().px(7).gap(4).items_center().justify_center()
      .text_size(11).text_color(c.fg).tooltip(tip).role("button").accessibility_label(label || tip).disabled(!enabled)
      .when(!!g, el => g.control(el, `ask-${id}`, { enabled, selected: id === "send" && enabled }))
      .when(!g, el => el.rounded(6).when(enabled, box => box.hover(s => s.bg(c.hover))))
      .when(enabled, el => el.cursor_pointer().on_click(click))
      .child(officeIcon(icon, c.fg, 13)).when(Boolean(label), el => el.child(label));
    const press = (key, icon, tip, label) => button(`key-${key}`, icon, tip,
      (_e, cx) => this.send(card, key, cx), label, active);
    const option = ({ key, label, selected }) => h_flex().id(`ask-key-${key}`).flex_none().min_h(30)
      .items_center().gap(8).px(8).py(4).tooltip(`Press ${key} · ${label}`)
      .role("button").accessibility_label(`${key}. ${label}`).disabled(!active)
      .when(!!g, el => g.control(el, `ask-key-${key}`, { enabled: active, selected, radius: 11 }))
      .when(!g, el => el.rounded(7).border(1).border_color(selected ? accent : c.border).bg(selected ? tint : c.bg)
        .when(active, box => box.hover(s => s.border_color(accent).bg(c.hover))))
      .when(active, el => el.cursor_pointer().on_click((_e, cx) => this.send(card, key, cx)))
      .child(h_flex().id(`ask-number-${key}`).size(20).flex_none().items_center().justify_center().rounded(g ? 7 : 5)
        .when(!!g && !selected, el => g.pill(el, { radius: 7 }))
        .when(!g || selected, el => el.bg(selected ? accent : c.hover))
        .text_size(11).font_semibold().text_color(selected ? c.ink : c.fg).child(key))
      .child(div().id(`ask-label-${key}`).flex_1().min_w(0).text_size(12).text_color(c.fg).child(label))
      .when(selected, el => el.child(div().id(`ask-marker-${key}`).flex_none()
        .child(officeIcon("right", accent, 13))));
    const count = this.addresses.length;
    const step = delta => (_e, cx) => {
      this.reset(this.addresses[(this.index + delta + count) % count]);
      this.poll(cx);
      cx.notify();
    };
    const status = card.error || (card.unavailable || !card.address ? "No live prompt. Inspect the terminal."
      : !card.screen ? "Reading prompt…" : this.sending ? "Sending…" : card.sent ? "Sent · waiting for the next prompt…" : "");
    const yn = /\[y\/n\]|\(y\/n\)/i.test(card.question.at(-1) ?? "");
    const pending = !card.error && !card.unavailable && card.address && !card.screen;
    return v_flex().gap(6).flex_none().text_size(11.5).text_color(c.fg)
      .when(Boolean(card.screen), el => el.child(v_flex().id(`ask-lines-${card.address}`).max_h(180)
        .opacity(active ? 1 : 0.65).transition("opacity", fade).gap(4).overflow_y_scrollbar()
        .when(card.question.length > 0, box => box.child(h_flex().flex_none().items_start().gap(6).py(3)
          .when(!!g, el => el.rounded(11).px(8).py(7).bg(g.bar).border(1).border_color(g.rule))
          .child(officeIcon("prompt", accent, 16))
          .child(v_flex().flex_1().min_w(0).children(card.question.map((q, i) => {
            const last = i === card.question.length - 1;
            return div().flex_none().text_size(last ? 12.5 : 11.5).text_color(last ? c.fg : c.muted)
              .when(!last, row => row.font_family(mono)).when(last, row => row.font_medium()).child(q);
          })))))
        .children(card.options.map(option))))
      .when(count > 1 || Boolean(card.screen), el => el.child(h_flex().id("ask-tools").flex_wrap().gap(6).items_center()
        .when(count > 1, row => row.child(group("agents")
          .child(button("prev", "left", "Previous agent", step(-1)))
          .child(div().flex_none().text_color(c.muted).child(`${this.index + 1}/${count}`))
          .child(button("next", "right", "Next agent", step(1)))))
        .when(Boolean(card.screen) && yn, row => row.child(group("choices").opacity(active ? 1 : 0.6)
          .child(press("y", "check", "Press Y", "Yes")).child(press("n", "close", "Press N", "No"))))
        .when(Boolean(card.screen), row => row.child(group("keys").opacity(active ? 1 : 0.6)
          .child(press("up", "up", "Move selection up")).child(press("down", "down", "Move selection down"))
          .child(press("enter", "enter", "Press Enter", "Enter")).child(press("esc", "close", "Press Escape", "Esc"))))))
      .when(Boolean(status) && (!card.screen || Boolean(card.error)), el => el.child(h_flex().id("ask-status")
        .gap(6).items_start().flex_none()
        .child(officeIcon(pending ? "spinner" : "prompt", statusColor))
        .child(div().flex_1().min_w(0).text_color(statusColor).child(status))))
      .when(Boolean(card.screen), el => el.child(h_flex().id("ask-reply").h(34).items_center().gap(6).pl(9).pr(3)
        .rounded(c.glass ? 12 : 8).bg(c.glass?.input ?? c.bg).border(1)
        .border_color(this.focused ? c.glass?.focus ?? c.accent : c.glass?.edge ?? c.border)
        .when(!!c.glass && !this.focused, el => el.hover(s => s.border_color(c.glass.rim)))
        .child(officeIcon("edit", this.focused ? accent : c.muted, 13))
        .child(Input.new(this.input).flex_1().min_w(0).h(28).text_size(12).text_color(c.fg))
        .child(button("send", this.sending ? "spinner" : card.sent ? "check" : "send", status || "Send text reply",
          (_e, cx) => this.send(card, null, cx), card.sent ? "Sent" : "Send", active)
          .when(!g, el => el.bg(tint).border(1).border_color(accent))
          .opacity(active ? 1 : 0.65).transition("opacity", fade))));
  }
}
