"use client";

import Link from "next/link";
import { appPath } from "@/lib/paths";
import { AppShell } from "@/components/AppShell";
import { RequiresConvex } from "@/components/RequiresConvex";
import { SampleDinnerButton } from "@/components/SampleDinnerButton";

export default function HomePage() {
  return (
    <AppShell wide>
      <section className="landing">
        <div className="landing__intro">
          <h1>Find a fair place to meet.</h1>
          <p className="landing__description">Pick a spot that works for everyone’s commute and budget.</p>
          <div className="landing__demo">
            <p>See what happens when four friends enter their starting points.</p>
            <RequiresConvex>
              <SampleDinnerButton forceMockRoutes showTips label="Try the 4-person demo" className="btn btn-primary landing__start" />
            </RequiresConvex>
          </div>
          <div className="landing__actions">
            <Link className="btn btn-secondary" href={appPath("/new/")}>Enter locations myself</Link>
            <Link className="btn btn-ghost" href={appPath("/create/?invite=1")}>Invite friends</Link>
          </div>
        </div>
        <figure className="landing-preview">
          <figcaption>
            <strong>Dinner in Bengaluru</strong>
            <span>Example meetup</span>
          </figcaption>
          <div className="landing-preview__map">
            {["whitefield", "indiranagar", "hsr", "koramangala"].map((place) => (
              <span key={place} aria-hidden className={`landing-preview__route landing-preview__route--${place}`} />
            ))}
            <span className="landing-preview__person landing-preview__person--whitefield">Whitefield</span>
            <span className="landing-preview__person landing-preview__person--indiranagar">Indiranagar</span>
            <span className="landing-preview__person landing-preview__person--hsr">HSR Layout</span>
            <span className="landing-preview__person landing-preview__person--koramangala">Koramangala</span>
            <span className="landing-preview__spot">Meeting spot</span>
          </div>
        </figure>
      </section>
    </AppShell>
  );
}
