export default function ContactPage() {
  return (
    <main className="page">
      <section className="hero">
        <p className="kicker">JJ University</p>
        <h1>Get In Touch</h1>
        <div className="heroCopy">
          <p className="gold">Questions, errors, book issues, narrator stuff, weird ideas, or general “yo, wtf?” messages go here.</p>
        </div>
      </section>

      <section className="twoCol">
        <article className="mainStack">
          <section className="card goldCard"><h2>Before You Send It</h2><p>JJ University is still being built, cleaned, organized, and refined. If you found a typo, broken link, weird formatting issue, factual mistake, missing cover, or a book that refuses to load like it has personal beef with you, that’s useful.</p><p>Send the title, what happened, and where you saw it. The more specific you are, the easier it is to fix.</p></section>

          <section className="card"><h2>Best Reasons To Reach Out</h2><p>Book problems, corrections, audiobook questions, general messages, ideas, reactions, and anything that helps make the archive better.</p></section>

          <section className="card goldCard">
            <h2>Send A Message</h2>
            <form className="formGrid" action="https://formsubmit.co/ajax/jamesjj0381@gmail.com" method="POST">
              <input type="hidden" name="_subject" value="New JJ University contact message" />
              <input type="hidden" name="_captcha" value="false" />
              <label>Name<input className="input" type="text" name="name" placeholder="Your name" required /></label>
              <label>Email<input className="input" type="email" name="email" placeholder="your@email.com" required /></label>
              <label>Subject<select className="select" name="subject" required><option>Book issue</option><option>Correction</option><option>Audiobook question</option><option>General message</option><option>Other</option></select></label>
              <label>Message<textarea name="message" rows={7} placeholder="What’s up?" required /></label>
              <button className="formBtn" type="submit">Send Message</button>
            </form>
          </section>
        </article>

        <aside className="sideStack">
          <div className="sideCard gold"><h3>Helpful Details</h3><p>If something is broken, include the book title, page/link, and what device or browser you were using.</p></div>
          <div className="sideCard"><h3>Corrections</h3><p>Be specific. “This line is wrong because…” is way more useful than “this book is cooked.”</p></div>
        </aside>
      </section>
    </main>
  );
}

