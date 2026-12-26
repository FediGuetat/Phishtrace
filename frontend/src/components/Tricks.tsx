import type { ReactNode } from "react";

export interface Trick {
  name: string;
  points: string;
  text: string;
  example: ReactNode;
  check: string;
  advice: string;
}

// same order as the marks around the print
export const TRICK_CARDS: Trick[] = [
  {
    name: "brand_impersonation",
    points: "40 points",
    text: "The name in front of an address is free text. Anyone can write PayPal there, and many phones show only the name.",
    example: (
      <>
        <span>From</span> PayPal Support &lt;help@<mark>account-check.example</mark>&gt;
      </>
    ),
    check:
      "Looks for a known brand in the name, then compares the address with the real domains of that brand.",
    advice: "Tap the name and read what comes after the @.",
  },
  {
    name: "lookalike_domain",
    points: "40 points",
    text: "One character is swapped for its twin: 1 for l, 0 for o, rn for m. Foreign letters can even look exactly the same.",
    example: (
      <>
        <span>Real</span> paypal.com
        <br />
        <span>Fake</span> paypa<mark>1</mark>.com
      </>
    ),
    check:
      "Swaps the twins back and looks for a brand in the result. It also flags the code that hides foreign letters.",
    advice: "Do not use the link. Type the address yourself.",
  },
  {
    name: "link_mismatch",
    points: "40 points",
    text: "A link has two parts: the text you read and the address it opens. Nothing forces them to match.",
    example: (
      <>
        <span>Shows</span> www.paypal.com/login
        <br />
        <span>Opens</span> <mark>login-check.example</mark>/paypal
      </>
    ),
    check: "Compares both parts of every link that shows a web address.",
    advice:
      "Hold the mouse over a link, or press it long on a phone, to see the target.",
  },
  {
    name: "suspicious_url",
    points: "20 to 40 points",
    text: "Some links hide where they go. A browser ignores everything before an @, so this one never reaches PayPal.",
    example: (
      <>
        https://paypal.com<mark>@203.0.113.9</mark>/login
        <br />
        https://<mark>bit.ly</mark>/a1b2c3
      </>
    ),
    check:
      "Looks for an @ in the address, a bare number instead of a name, and 11 known link shorteners.",
    advice: "A bank has no reason to shorten its links. Open its app instead.",
  },
  {
    name: "reply_to_mismatch",
    points: "20 points",
    text: "An email can ask your mail program to send the answer somewhere else. You reply to the shop, and a stranger reads it.",
    example: (
      <>
        <span>From</span> service@shop.example
        <br />
        <span>Reply to</span> <mark>billing@other-mail.example</mark>
      </>
    ),
    check: "Compares the two domains. Real newsletters do this too, so it counts less.",
    advice: "Look at the address again after you press reply.",
  },
  {
    name: "urgency_language",
    points: "10 to 20 points",
    text: "Fear and hurry switch off careful reading. So the email gives you a deadline and a threat, and one easy button.",
    example: (
      <>
        Your <mark>account has been suspended</mark>. Confirm{" "}
        <mark>within 24 hours</mark>.
      </>
    ),
    check:
      "Searches for 12 typical phrases. Real banks write like this sometimes, so words alone never count much.",
    advice: "The more it hurries you, the slower you should go.",
  },
  {
    name: "dangerous_attachment",
    points: "20 to 40 points",
    text: "Windows can hide the end of a file name. What looks like a bill is then a program that starts with a double click.",
    example: (
      <>
        <span>Looks like</span> invoice.pdf
        <br />
        <span>Really is</span> invoice.pdf<mark>.exe</mark>
      </>
    ),
    check:
      "Reads the real file ending and compares it with the type in the email. Phishtrace never opens the file.",
    advice: "Did not expect a file? Ask the sender another way first.",
  },
  {
    name: "auth_failure",
    points: "10 to 40 points",
    text: "Your mail provider checks every email for a kind of seal: was it really sent by that domain? A failed seal is easy to miss.",
    example: (
      <>
        <span>spf</span> <mark>fail</mark>
        <br />
        <span>dkim</span> <mark>fail</mark>
        <br />
        <span>dmarc</span> <mark>fail</mark>
      </>
    ),
    check:
      "Reads the result that your provider wrote into the email. No result means unknown, not guilty.",
    advice: "In Gmail, open Show original to see these three lines.",
  },
];
