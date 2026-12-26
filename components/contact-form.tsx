"use client";

import { FormEvent, KeyboardEvent, ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { CheckDraw } from "./check-draw";
import { useMorphedValue, useMorphingText } from "./use-morphing-text";
import type { MessagePlane } from "@/lib/pack/message-plane";
import { playHit } from "@/lib/pack/sound";
import { MIX } from "@/lib/pack/sound-levels";
import {
  CONTACT_LIMITS,
  HONEYPOT_FIELD,
  cleanContactField,
  normalizeContactInput,
} from "@/lib/contact-rules";
import { NOT_SENT, onItsWay, readAnswer, sendMessage, type Answer } from "@/lib/contact-send";

type FieldName = "name" | "email" | "message";
type Phase = "idle" | "sending" | "sent";
type StatusLine = { text: string; failure: boolean };

const MESSAGES: Record<FieldName, string> = {
  name: "Enter your name.",
  email: "Enter a valid email address.",
  message: "Write a message.",
};

/**
 * The route's own rules (lib/contact-rules.ts), checked here first so each
 * field names its own problem: the limits by name, anything else the route
 * would refuse as the field's own message. The message has no maxLength on
 * its input: a long paste keeps its text, to be trimmed.
 */
function validate(field: FieldName, raw: string): string | undefined {
  const value = normalizeContactInput(raw, field);
  const v = value.trim();
  if (field === "email" && v.length > CONTACT_LIMITS.email)
    return "Keep the address to 320 characters.";
  if (field === "name" && v.length > CONTACT_LIMITS.name)
    return "Keep your name to 200 characters.";
  if (field === "message" && v.length > CONTACT_LIMITS.message)
    return "Keep it to 5,000 characters.";
  return cleanContactField(value, field) === null ? MESSAGES[field] : undefined;
}

const SENT = "Sent. I’ll reply by email.";
/** Longest the receipt waits for the paper plane to be folded. */
const FOLD_TIMEOUT_MS = 1500;

/**
 * The draft, per tab: it survives the page folding back into its card, the
 * browser's Back and a reload, and goes once a message is sent. Storage can
 * be blocked (private modes), so every call is guarded.
 */
const DRAFT_KEY = "contact-draft";
const FIELDS: FieldName[] = ["name", "email", "message"];

function fieldOf(form: HTMLFormElement, name: FieldName) {
  return form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null;
}

function saveDraft(form: HTMLFormElement): boolean {
  const draft = Object.fromEntries(FIELDS.map((f) => [f, fieldOf(form, f)?.value ?? ""]));
  const dirty = FIELDS.some((f) => draft[f].trim() !== "");
  try {
    if (dirty) sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else sessionStorage.removeItem(DRAFT_KEY);
  } catch {}
  return dirty;
}

function restoreDraft(form: HTMLFormElement): boolean {
  let draft: unknown = null;
  try {
    draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null");
  } catch {}
  if (!draft || typeof draft !== "object") return false;
  let dirty = false;
  for (const f of FIELDS) {
    const value = (draft as Record<string, unknown>)[f];
    const el = fieldOf(form, f);
    if (typeof value !== "string" || !el || el.value) continue;
    el.value = value;
    if (value.trim()) dirty = true;
  }
  return dirty;
}

function clearDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {}
}

/**
 * The message is as tall as its text (field-sizing in ui/textarea.tsx). An older
 * Safari cannot do that, so there the height is set from the text here. Its
 * row holds its own height meanwhile: the page never gets shorter in between,
 * so it does not jump.
 */
function growField(field: HTMLElement) {
  const row = field.closest<HTMLElement>(".letter-row");
  if (!row || CSS.supports("field-sizing", "content")) return;
  row.style.minHeight = `${row.offsetHeight}px`;
  field.style.height = "auto";
  field.style.height = `${field.scrollHeight}px`;
  row.style.minHeight = "";
}

/** The foot of the line being written, in the window. */
function writtenLine(field: HTMLTextAreaElement) {
  const { bottom } = field.getBoundingClientRect();
  const foot = bottom - parseFloat(getComputedStyle(field).paddingBottom);
  const at = field.selectionEnd;
  if (at === field.value.length) return foot;
  // Half way up the text: as much higher as what comes after it is tall.
  const copy = field.cloneNode() as HTMLTextAreaElement;
  copy.removeAttribute("id");
  copy.removeAttribute("name");
  copy.style.cssText = `position:absolute;visibility:hidden;height:0;min-height:0;width:${field.offsetWidth}px`;
  field.after(copy);
  const [whole, before] = [field.value, field.value.slice(0, at)].map((text) => {
    copy.value = text;
    return copy.scrollHeight;
  });
  copy.remove();
  return foot - (whole - before);
}

/** How far that line stays clear of the keyboard (px): Safari's small address bar lies over its edge. */
const CLEAR_OF_KEYS = 40;

/**
 * An iPhone lays its keyboard over the page and scrolls to the words before
 * the field has grown, so the line being written ended up underneath. This
 * brings it up, with room under the page for as long as the field is written in.
 * (Safari has innerHeight grow with the page once it has scrolled it for the
 * keyboard, and counts the scroll from the part that shows: neither is a
 * measure of what is hidden.)
 */
function keepInSight(field: HTMLTextAreaElement, again = true) {
  const view = window.visualViewport;
  const keys = view ? document.documentElement.clientHeight - view.height : 0;
  if (!view || keys < 120) return;
  const shown = view.pageTop - window.scrollY + view.height;
  const hidden = Math.ceil(writtenLine(field) + CLEAR_OF_KEYS - shown);
  if (hidden <= 0) return;
  document.body.style.paddingBottom ||= `${keys}px`;
  window.scrollBy({ top: hidden, behavior: "instant" });
  // The new room counts from the next frame on.
  if (again) requestAnimationFrame(() => keepInSight(field, false));
}

/** The room goes again with the keyboard, the page first where it would end up. */
function giveRoomBack() {
  const { body, documentElement: page } = document;
  const room = parseFloat(body.style.paddingBottom) || 0;
  if (!room) return;
  const end = page.scrollHeight - room - window.innerHeight;
  if (window.scrollY > end) window.scrollTo({ top: Math.max(0, end) });
  setTimeout(() => (body.style.paddingBottom = ""), 500);
}

/** The paper plane a message leaves as; it comes in once someone writes. */
type PlaneModule = typeof import("@/lib/pack/message-plane");
let planeModule: PlaneModule | null = null;
const loadPlane = () =>
  void import("@/lib/pack/message-plane").then(
    (m) => (planeModule = m),
    () => {},
  );

const inputClasses = "field-input text-base focus-visible:ring-0 aria-invalid:ring-0";

interface ContactFieldProps {
  id: string;
  name: FieldName;
  label: string;
  error?: string;
  children: ReactNode;
}

/**
 * A shadcn-style field (Field + data-invalid/aria-invalid) as a row of the
 * letter: an uppercase mono label, the words beside it and the row's own
 * rule, which draws in ink from the left while the row is written on. The
 * error has its place inside the row, so nothing moves when it shows.
 */
function ContactField({ id, label, error, children }: ContactFieldProps) {
  // The line blurs across a change of message and fades out when it clears.
  // A new one is drawn from `error` until the hook takes it over, so it is on
  // screen in the same render that marks the field invalid (aria-describedby).
  const shown = useMorphedValue(error ?? "");
  const line = shown.text || error;
  return (
    <Field
      className="letter-row data-[invalid=true]:text-foreground"
      data-invalid={error ? true : undefined}
    >
      {/* Red only on the field's rule and its help text; the label stays ink. */}
      <FieldLabel
        htmlFor={id}
        className="letter-label font-mono text-[0.75rem] font-normal uppercase tracking-[0.08em]"
      >
        {label}
      </FieldLabel>
      {children}
      <div className="letter-error">
        {line && (
          <FieldError
            id={`${id}-error`}
            className={cn(
              "pack-fade-in morphable block text-[0.8125rem] leading-tight",
              shown.morphing && "morphing",
              shown.leaving && "leaving",
            )}
          >
            {line}
          </FieldError>
        )}
      </div>
    </Field>
  );
}

/**
 * The contact form: inline validation (after blur, then live), sent through
 * /api/contact (Resend), a button that morphs into a spinner and then draws
 * a check on success, with no toasts. One press sends.
 */
export function ContactForm() {
  // A message can still be on its way from before the visitor left the page.
  const [phase, setPhase] = useState<Phase>(() => (onItsWay() ? "sending" : "idle"));
  // The status line and whether it reports a failure (set in ink, not grey:
  // a message that did not go is the one line a visitor must not miss).
  const [status, setStatus] = useState<StatusLine>({ text: "", failure: false });
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});
  // Any field holds text (the draft is kept; see DRAFT_KEY).
  const [dirty, setDirty] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const {
    text: buttonText,
    morphing,
    morph,
  } = useMorphingText(phase === "sending" ? "Sending…" : "Send message");
  const statusM = useMorphedValue(status.text);
  // The words are on their way: until the answer is there the sheet takes no
  // others (they would go unseen, and then with the ones that were sent).
  const away = phase === "sending" ? { readOnly: true, tabIndex: -1 } : {};
  // A press clears the last line, and the next one goes up only once the
  // hook has dropped it, however slow the page is: a fast answer never brings
  // the old line back. With nothing on screen it goes up at once.
  const [nextStatus, setNextStatus] = useState<StatusLine | null>(null);
  useEffect(() => {
    if (nextStatus === null || statusM.text) return;
    setStatus(nextStatus);
    setNextStatus(null);
  }, [nextStatus, statusM.text]);

  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Counts up as the page goes away, so a late answer finds nobody here.
  const visit = useRef(0);
  const plane = useRef<MessagePlane | null>(null);
  // The message field's height is held through the receipt (see handleSubmit).
  const heldHeight = useRef(false);

  // The height goes on the field's next input, so it follows its text again.
  function followText(field: HTMLTextAreaElement) {
    if (heldHeight.current) field.style.height = "";
    heldHeight.current = false;
    growField(field);
    keepInSight(field);
  }

  // The sheet under the one that was sent is a fresh one: with the answer read
  // it goes back to a sheet's own height, Send and the answer with it.
  function freshSheet(field: HTMLTextAreaElement) {
    if (!heldHeight.current) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const pad = field.closest<HTMLElement>(".letter-pad")!;
    const tall = field.offsetHeight;
    heldHeight.current = false;
    // Measured with the pad held, or the page would be short for a moment and
    // lose its place.
    pad.style.minHeight = `${pad.offsetHeight}px`;
    field.style.height = "";
    growField(field);
    const rest = field.offsetHeight;
    pad.style.minHeight = "";
    field.animate([{ height: `${tall}px` }, { height: `${rest}px` }], {
      duration: 480,
      easing: "cubic-bezier(0.45, 0, 0.15, 1)",
    });
  }

  useEffect(
    () => () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
      visit.current++;
      plane.current?.destroy();
      // A field that goes with its page does not say it lost the focus: the
      // room made for the keyboard goes here (giveRoomBack).
      document.body.style.paddingBottom = "";
    },
    [],
  );

  // A draft from earlier in this tab comes back into the empty fields.
  useEffect(() => {
    if (!formRef.current || !restoreDraft(formRef.current)) return;
    setDirty(true);
    loadPlane();
    const message = fieldOf(formRef.current, "message");
    if (message) growField(message);
  }, []);

  // What came of a message the visitor walked away from.
  useEffect(() => {
    const answer = onItsWay();
    if (answer && formRef.current) void finish(answer, formRef.current);
    if (answer) return;
    const last = readAnswer();
    if (last?.sent) setNextStatus({ text: SENT, failure: false });
    else if (last) setNextStatus({ text: last.reason || NOT_SENT, failure: true });
    // Only as the page opens: finish() works on refs and setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A press on Send from before the form listened was kept (EARLY in the root
  // layout): it counts now.
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    form.dataset.ready = "";
    if (form.dataset.due === undefined) return;
    delete form.dataset.due;
    if (form.requestSubmit) form.requestSubmit();
    else form.querySelector<HTMLButtonElement>("[type=submit]")?.click();
  }, []);

  // Turned on its side, a phone gives the same text fewer lines.
  useEffect(() => {
    let width = window.innerWidth;
    const turned = () => {
      if (window.innerWidth === width || !formRef.current) return;
      width = window.innerWidth;
      const message = fieldOf(formRef.current, "message");
      if (message?.value) growField(message);
    };
    window.addEventListener("resize", turned);
    return () => window.removeEventListener("resize", turned);
  }, []);

  // Reward early, punish late: leaving an EMPTY field shows no error (a
  // required field is only enforced on send); leaving one with invalid
  // content (a malformed address) shows the error at once.
  function handleBlur(field: FieldName, value: string) {
    if (!value.trim()) return;
    setTouched((t) => ({ ...t, [field]: true }));
    setErrors((e) => ({ ...e, [field]: validate(field, value) }));
  }

  // While typing, an error already shown keeps up with the value (it clears,
  // or names the new problem); a new one waits for the field to be left or sent.
  function handleChange(field: FieldName, value: string) {
    if (!touched[field]) return;
    setErrors((e) => (e[field] ? { ...e, [field]: validate(field, value) } : e));
  }

  // Enter in a single-line field moves to the next one instead of submitting
  // the whole form (no accidental "everything red"); sending is the button's
  // explicit job.
  function focusNextOnEnter(next: FieldName) {
    return (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      (event.currentTarget.form?.elements.namedItem(next) as HTMLElement | null)?.focus();
    };
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase !== "idle" || onItsWay()) return;
    // A new press clears the last line (the receipt or a failure); the next
    // one waits for that clear to finish (see nextStatus).
    setNextStatus(null);
    setStatus((line) => ({ ...line, text: "" }));

    const form = event.currentTarget;
    const data = new FormData(form);
    const values = {
      name: normalizeContactInput(String(data.get("name") ?? ""), "name"),
      email: String(data.get("email") ?? ""),
      message: String(data.get("message") ?? ""),
    };
    // The field people never see goes along; the route drops a filled one.
    const trap = String(data.get(HONEYPOT_FIELD) ?? "");

    const nextErrors = {
      name: validate("name", values.name),
      email: validate("email", values.email),
      message: validate("message", values.message),
    };
    setTouched({ name: true, email: true, message: true });
    setErrors(nextErrors);

    const firstInvalid = (Object.keys(nextErrors) as FieldName[]).find((k) => nextErrors[k]);
    if (firstInvalid) {
      (form.elements.namedItem(firstInvalid) as HTMLElement | null)?.focus();
      return;
    }

    setPhase("sending");
    morph("Sending…");
    playHit(MIX.send);
    // The sheet with the words lifts off the one under it and folds while the
    // message is on its way. Without the module (or motion) the button says it all.
    plane.current?.destroy();
    plane.current =
      planeModule && sheetRef.current && !matchMedia("(prefers-reduced-motion: reduce)").matches
        ? planeModule.foldMessage(
            sheetRef.current,
            form.closest(".pack-page")?.querySelector(".paper-view img") ?? null,
          )
        : null;

    const answer = sendMessage({ ...values, [HONEYPOT_FIELD]: trap });
    // The kept draft goes with the message, whether or not this page is still open.
    void answer.then(({ sent }) => sent && clearDraft());
    void finish(answer, form);
  }

  /** The answer to a message, from the press here or from before the visitor left. */
  async function finish(answer: Promise<Answer>, form: HTMLFormElement) {
    const mine = visit.current;
    const { sent, reason } = await answer;
    if (visit.current !== mine) return;
    if (!sent) {
      // Here to see it, so it need not wait for the next visit.
      readAnswer();
      // The sheet unfolds back onto the page, words and all.
      plane.current?.unfold();
      morph("Send message");
      playHit(MIX.error);
      setNextStatus({ text: reason || NOT_SENT, failure: true });
      setPhase("idle");
      return;
    }
    // The answer can beat the folds: the plane leaves once it is one. A tab in
    // the background has no frames to fold in, so the wait has an end.
    await Promise.race([
      plane.current?.folded,
      new Promise((done) => setTimeout(done, FOLD_TIMEOUT_MS)),
    ]);
    if (visit.current !== mine) return;
    readAnswer();
    if (plane.current) {
      plane.current.fly();
      playHit(MIX.rise);
    }
    setPhase("sent");
    morph("");
    playHit(MIX.sent);
    setNextStatus({ text: SENT, failure: false });
    // The field grows with its text (field-sizing), so emptying a long
    // message would shrink it in one frame and lift the Send row under the
    // pointer as the check draws. It keeps its height until that is over.
    const message = fieldOf(form, "message");
    if (message) {
      message.style.height = `${message.offsetHeight}px`;
      heldHeight.current = true;
    }
    form.reset();
    clearDraft();
    setDirty(false);
    setTouched({});
    setErrors({});
    // The button comes back; the receipt stays until the next press.
    resetTimer.current = setTimeout(() => {
      resetTimer.current = null;
      morph("Send message");
      setPhase("idle");
      if (message) freshSheet(message as HTMLTextAreaElement);
    }, 2600);
  }

  return (
    // method="post": before hydration a native submit must not put the
    // fields in the address bar; a POST to the page just returns the page.
    // data-busy keeps Escape from folding the page mid-send (pack-experience).
    <form
      ref={formRef}
      method="post"
      onSubmit={handleSubmit}
      onInput={(e) => setDirty(saveDraft(e.currentTarget))}
      onFocus={loadPlane}
      noValidate
      suppressHydrationWarning
      data-dirty={dirty ? "" : undefined}
      data-busy={phase === "sending" ? "" : undefined}
      className="flex flex-col gap-5 sm:gap-7"
    >
      {/* One sheet of paper, and it is what folds: another lies under it. */}
      <div className="letter-pad">
        <div ref={sheetRef} className="letter">
          <ContactField
            id="contact-name"
            name="name"
            label="Name"
            error={touched.name ? errors.name : undefined}
          >
            <Input
              id="contact-name"
              name="name"
              type="text"
              autoComplete="name"
              autoCapitalize="words"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              maxLength={CONTACT_LIMITS.name}
              required
              aria-invalid={touched.name && errors.name ? true : undefined}
              aria-describedby={touched.name && errors.name ? "contact-name-error" : undefined}
              className={inputClasses}
              onBlur={(e) => handleBlur("name", e.currentTarget.value)}
              onChange={(e) => handleChange("name", e.currentTarget.value)}
              onKeyDown={focusNextOnEnter("email")}
              {...away}
            />
          </ContactField>
          <ContactField
            id="contact-email"
            name="email"
            label="Email"
            error={touched.email ? errors.email : undefined}
          >
            <Input
              id="contact-email"
              name="email"
              type="email"
              autoComplete="email"
              enterKeyHint="next"
              maxLength={CONTACT_LIMITS.email}
              required
              aria-invalid={touched.email && errors.email ? true : undefined}
              aria-describedby={touched.email && errors.email ? "contact-email-error" : undefined}
              className={inputClasses}
              onBlur={(e) => handleBlur("email", e.currentTarget.value)}
              onChange={(e) => handleChange("email", e.currentTarget.value)}
              onKeyDown={focusNextOnEnter("message")}
              {...away}
            />
          </ContactField>
          <ContactField
            id="contact-message"
            name="message"
            label="Message"
            error={touched.message ? errors.message : undefined}
          >
            <Textarea
              id="contact-message"
              name="message"
              required
              aria-invalid={touched.message && errors.message ? true : undefined}
              aria-describedby={
                touched.message && errors.message ? "contact-message-error" : undefined
              }
              className={inputClasses}
              onFocus={(e) => {
                // A draft may be longer than what the keyboard leaves of the page.
                const field = e.currentTarget;
                const up = () => document.activeElement === field && keepInSight(field);
                window.visualViewport?.addEventListener("resize", up, { once: true });
              }}
              onBlur={(e) => {
                giveRoomBack();
                handleBlur("message", e.currentTarget.value);
              }}
              onChange={(e) => {
                followText(e.currentTarget);
                handleChange("message", e.currentTarget.value);
              }}
              {...away}
            />
          </ContactField>
        </div>
      </div>
      {/* Off screen, out of the tab order and hidden from assistive tech:
          only a bot that fills every input fills this (HONEYPOT_FIELD). The
          data attributes tell password managers to leave it alone. */}
      <div aria-hidden="true" className="sr-only">
        <input
          type="text"
          name={HONEYPOT_FIELD}
          tabIndex={-1}
          autoComplete="off"
          defaultValue=""
          data-1p-ignore=""
          data-lpignore="true"
          data-bwignore=""
          data-form-type="other"
        />
      </div>

      <div className="flex items-center gap-4">
        {/* Off while it sends and through the receipt, but still focusable: a
            native `disabled` would drop a keyboard visitor's focus, ring and
            all, mid-morph. Base UI marks it aria-disabled and data-disabled
            instead and ignores every key but Tab, so data-disabled turns the
            pointer off here (no hover, no press), as `disabled:` did. It keeps
            full opacity: the label's morph says it is busy.
            The press lands on the pills' strong curve (0.97 comes from
            ui/button.tsx); the release keeps the 272 ms spring. */}
        <Button
          type="submit"
          disabled={phase !== "idle"}
          focusableWhenDisabled
          aria-describedby="contact-send-help"
          // The receipt's label is a drawn check (aria-hidden): name it.
          aria-label={phase === "sent" ? "Sent" : undefined}
          className="relative min-h-11 min-w-[9rem] rounded-full shadow-[0_1px_2px_#18211717,0_5px_14px_-7px_#18211730] transition-[scale,transform,background-color,box-shadow] duration-[272ms] [transition-timing-function:var(--spring)] hover:shadow-[0_1px_2px_#18211726,0_7px_16px_-5px_#18211766] active:duration-100 active:ease-strong data-disabled:pointer-events-none"
        >
          {/* The icons follow the label, so every swap happens under its blur.
              Under reduced motion the spinner stands still; the label's blur
              still carries the change. */}
          <span
            className={cn(
              "morphable inline-flex items-center justify-center gap-2",
              morphing && "morphing",
            )}
          >
            {buttonText === "Sending…" && (
              <Spinner
                data-icon="inline-start"
                className="[animation-duration:600ms] motion-reduce:animate-none"
              />
            )}
            {buttonText === "" ? <CheckDraw /> : buttonText}
          </span>
        </Button>
        {/* One quiet line for the state of the send. It fades in as it
            appears, blurs across a change and fades out when it clears. */}
        <p
          id="contact-send-help"
          role="status"
          className={cn(
            "min-h-[1.4em] text-sm",
            status.failure ? "font-medium text-[#272a29]" : "text-muted-foreground",
          )}
        >
          {statusM.text && (
            <span
              className={cn(
                "morphable pack-fade-in-place",
                statusM.morphing && "morphing",
                statusM.leaving && "leaving",
              )}
            >
              {statusM.text}
            </span>
          )}
        </p>
      </div>
    </form>
  );
}
