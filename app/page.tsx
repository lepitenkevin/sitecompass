import type { Metadata } from "next";
import Link from "next/link";
import { Activity, ArrowRight, ChartNoAxesCombined, CircleAlert, Compass, Globe2, History, ListChecks, ScanLine, Tag } from "lucide-react";
import { FaFacebookF, FaInstagram, FaLinkedinIn, FaXTwitter } from "react-icons/fa6";
import "./home.css";

export const metadata: Metadata = {
  title: "Sitecompass | Technical SEO audits",
  description: "Audit up to 1,000 public pages, prioritize SEO fixes, and track the health of multiple websites.",
};

const signup = "/login?mode=signup";
const socialLinks = [
  { name: "Facebook", icon: FaFacebookF },
  { name: "Instagram", icon: FaInstagram },
  { name: "LinkedIn", icon: FaLinkedinIn },
  { name: "X", icon: FaXTwitter },
];
const services = [
  { icon: ScanLine, title: "Technical SEO audits", text: "Crawl your public pages and check titles, descriptions, headings, image alt text, HTTP errors, and indexing directives." },
  { icon: CircleAlert, title: "Prioritized findings", text: "See affected URLs and guidance on what to fix. Export findings to CSV to share with your team." },
  { icon: Globe2, title: "Projects", text: "Manage your websites in one account and switch between their reports and active crawls." },
  { icon: Activity, title: "Background crawls", text: "Audit up to 1,000 pages. Larger runs save progress so you can return later." },
  { icon: History, title: "Audit history", text: "Run another audit after making changes and compare your site health over time." },
  { icon: ChartNoAxesCombined, title: "Position Tracking", text: "Compare keyword positions over time using manual entries or Search Console CSV imports." },
];

const steps = [
  { title: "Create an account", text: "Choose a username and password to open your private workspace." },
  { title: "Add a website", text: "Save a public website URL. Choose New audit and set the page limit." },
  { title: "Review your results", text: "Open the report to see your site health, affected pages, and suggested fixes." },
];

function Brand() {
  return <Link className="home-brand" href="/" aria-label="Sitecompass home"><span><Compass size={22} aria-hidden="true" /></span>Sitecompass</Link>;
}

function AuditPreview() {
  return <figure className="home-preview">
    <figcaption className="home-preview-header">
      <span className="home-preview-icon"><Globe2 size={20} aria-hidden="true" /></span>
      <div><strong>Site audit overview</strong><span>example.com</span></div>
      <span className="home-preview-label">Example report</span>
    </figcaption>
    <div className="home-preview-body">
      <div className="home-preview-health">
        <div className="home-preview-ring"><strong>96<span>%</span></strong></div>
        <div><strong>Site health</strong><p>24 pages crawled</p></div>
      </div>
      <dl className="home-preview-totals">
        <div><dt>Errors</dt><dd>2</dd></div>
        <div><dt>Warnings</dt><dd>6</dd></div>
        <div><dt>Notices</dt><dd>3</dd></div>
      </dl>
      <div className="home-preview-issues">
        <strong><ListChecks size={16} aria-hidden="true" /> Top issues</strong>
        <ul>
          <li><span className="home-preview-dot red" aria-hidden="true" /> Pages returned an HTTP error <span>2 pages</span></li>
          <li><span className="home-preview-dot amber" aria-hidden="true" /> Missing meta descriptions <span>4 pages</span></li>
          <li><span className="home-preview-dot purple" aria-hidden="true" /> Pages with long titles <span>3 pages</span></li>
        </ul>
      </div>
    </div>
  </figure>;
}

export default function Home() {
  return <div className="home-page">
    <header className="home-header">
      <div className="home-width home-header-inner">
        <Brand />
        <nav className="home-nav" aria-label="Home navigation">
          <a href="#services">Services</a>
          <a href="#getting-started">Getting started</a>
          <a href="#pricing">Pricing</a>
        </nav>
        <div className="home-header-actions">
          <Link href="/login" className="home-signin">Sign in</Link>
          <Link href={signup} className="button primary home-header-cta">Get started</Link>
        </div>
      </div>
    </header>

    <main>
      <section className="home-hero">
        <div className="home-width home-hero-inner">
          <div className="home-hero-copy">
            <p className="home-eyebrow"><ScanLine size={15} aria-hidden="true" /> Technical SEO audits</p>
            <h1>Find and fix your site’s <span>SEO issues.</span></h1>
            <p className="home-hero-description">See what needs fixing, which pages are affected, and how your site improves after each audit.</p>
            <div className="home-hero-actions">
              <Link className="button primary" href={signup}>Run your first audit <ArrowRight size={17} aria-hidden="true" /></Link>
              <a className="button secondary" href="#services">Explore services</a>
            </div>
          </div>
          <AuditPreview />
        </div>
      </section>

      <section id="services" className="home-width home-section">
        <div className="home-section-heading">
          <h2>Services offered</h2>
          <p>Check your site, prioritize fixes, and see the results over time.</p>
        </div>
        <ul className="home-services">
          {services.map(({ icon: Icon, title, text }) => <li className="home-service" key={title}>
            <span className="home-service-icon"><Icon size={22} aria-hidden="true" /></span>
            <h3>{title}</h3>
            <p>{text}</p>
          </li>)}
        </ul>
      </section>

      <section id="getting-started" className="home-getting-started">
        <div className="home-width home-section">
          <div className="home-section-heading"><h2>How to get started</h2></div>
          <ol className="home-steps">
            {steps.map(({ title, text }, index) => <li key={title}>
              <span className="home-step-number">{index + 1}</span>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>)}
          </ol>
          <Link className="button primary home-start-cta" href={signup}>Create an account <ArrowRight size={17} aria-hidden="true" /></Link>
        </div>
      </section>

      <section id="pricing" className="home-width home-section home-pricing" aria-labelledby="pricing-title">
        <div className="home-pricing-panel">
          <div className="home-pricing-title">
            <span className="home-service-icon"><Tag size={22} aria-hidden="true" /></span>
            <h2 id="pricing-title">Pricing</h2>
          </div>
          <span className="home-pricing-status">Coming soon</span>
        </div>
      </section>
    </main>

    <footer className="home-width home-footer">
      <div className="home-footer-identity">
        <Brand />
        <p>© {new Date().getUTCFullYear()} Sitecompass. All rights reserved.</p>
      </div>
      <div className="home-footer-actions">
        <nav className="home-socials" aria-label="Social media">
          {socialLinks.map(({ name, icon: Icon }) => <a key={name} href="#" aria-label={name}>
            <Icon size={16} aria-hidden="true" />
          </a>)}
        </nav>
        <Link className="home-signin" href="/login">Sign in</Link>
      </div>
    </footer>
  </div>;
}
