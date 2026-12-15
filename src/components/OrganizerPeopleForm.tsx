"use client";

import { useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "next/navigation";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { getGuestId } from "@/lib/guest";
import { appPath } from "@/lib/paths";
import { LandmarkPicker } from "@/components/LandmarkPicker";
import { LocationPicker, type LocationValue } from "@/components/LocationPicker";
import { newTripLimits, toTripLimits, TripLimitsPicker, type TripLimitsDraft } from "@/components/TripLimitsPicker";
import { MAX_GROUP_SIZE, MAX_PERSON_NAME_LENGTH, validateMeetupArea, validateTripLimits } from "../../convex/lib/planningLimits";
import {
  ACTIVITY_OPTIONS,
  PERSON_COLORS,
  TRAVEL_MODES,
  type TravelPreference,
} from "@/lib/travelModes";
import { SAMPLE_DINNER_FRIENDS } from "@/lib/samplePeople";

export type OrganizerDraft = NonNullable<FunctionReturnType<typeof api.domain.plans.getOrganizerDraft>>;

type PersonDraft = {
  key: string;
  id?: Id<"participants">;
  name: string;
  location?: LocationValue;
  travelMode: TravelPreference;
  tripLimits: TripLimitsDraft;
  inviteSlot: boolean;
  joined?: boolean;
  hasOrigin?: boolean;
};

function newPerson(partial?: Partial<PersonDraft>): PersonDraft {
  return {
    key: Math.random().toString(36).slice(2),
    name: "",
    travelMode: "ANY",
    tripLimits: newTripLimits(),
    inviteSlot: false,
    ...partial,
  };
}

function getScheduleFields(timestamp: number) {
  const local = new Date(timestamp + 330 * 60_000).toISOString();
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}

function defaultMeetupTime() {
  const halfHour = 30 * 60_000;
  return Math.ceil((Date.now() + halfHour) / halfHour) * halfHour;
}

type Props = {
  example?: boolean;
  forceMockRoutes?: boolean;
  draft?: OrganizerDraft;
};

export function OrganizerPeopleForm({ example = false, forceMockRoutes = false, draft }: Props) {
  const create = useMutation(api.domain.plans.createWithParticipants);
  const update = useMutation(api.domain.plans.updateOrganizerPlan);
  const router = useRouter();
  const [people, setPeople] = useState<PersonDraft[]>(() => {
    if (draft) {
      return draft.people.map((person) => newPerson({
        key: person.id,
        id: person.id,
        name: person.displayName,
        location: person.origin ? {
          ...person.origin,
          label: person.origin.label ?? person.origin.displayName ?? "Starting point",
        } : undefined,
        travelMode: TRAVEL_MODES.find((mode) => mode.id === person.preferredModes?.[0])?.id ?? "ANY",
        tripLimits: newTripLimits(person),
        inviteSlot: person.editable && !person.hasOrigin,
        joined: !person.editable,
        hasOrigin: person.hasOrigin,
      }));
    }
    if (example) {
      return SAMPLE_DINNER_FRIENDS.map((friend) => newPerson({
        name: friend.name, location: friend.location, travelMode: friend.travelMode,
      }));
    }
    return [newPerson(), newPerson()];
  });
  const [activity, setActivity] = useState(
    ACTIVITY_OPTIONS.find((option) => option.id === draft?.plan.activityCategory)?.id ??
      ACTIVITY_OPTIONS[0].id,
  );
  const [schedule] = useState(() => getScheduleFields(draft?.plan.scheduledAt ?? defaultMeetupTime()));
  const [draftVersion] = useState(draft?.version);
  const [useSampleData, setUseSampleData] = useState(forceMockRoutes || draft?.forceMockRoutes === true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasInviteSlots = people.some((person) => person.inviteSlot || (person.joined && !person.hasOrigin));

  function updatePerson(key: string, patch: Partial<PersonDraft>) {
    setPeople((rows) => rows.map((row) => row.key === key ? { ...row, ...patch } : row));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!people[0]?.location || people.some((person) => !person.joined && !person.inviteSlot && !person.location)) {
      setError("Choose a starting point for each person or leave an invite slot.");
      return;
    }

    const fields = new FormData(event.currentTarget);
    const date = String(fields.get("date") || schedule.date);
    const time = String(fields.get("time") || schedule.time);
    const scheduledAt = Date.parse(`${date}T${time}:00+05:30`);
    if (!Number.isFinite(scheduledAt)) {
      setError("Choose a valid meetup date and time.");
      return;
    }

    setLoading(true);
    try {
      validateMeetupArea(people.filter((person) => !person.inviteSlot).map((person) => person.location), useSampleData);
      for (const person of people) {
        validateTripLimits(toTripLimits(person.tripLimits));
      }
      const activityOption = ACTIVITY_OPTIONS.find((option) => option.id === activity) ?? ACTIVITY_OPTIONS[0];
      const guestId = getGuestId();
      const settings = {
        guestId,
        mode: activityOption.mode,
        activityCategory: activityOption.id as "restaurant" | "cafe" | "movie_theater",
        activityType: activityOption.id === "movie_theater" ? "movie" : activityOption.id,
        scheduledAt,
        forceMockRoutes: useSampleData,
      };
      const entries = people.flatMap((person, index) => person.joined ? [] : [{
        id: person.id,
        displayName: person.name.trim() || (index === 0 ? "You" : `Friend ${index}`),
        preferredModes: person.travelMode === "ANY" ? [] : [person.travelMode],
        ...toTripLimits(person.tripLimits),
        inviteSlot: person.inviteSlot,
        origin: person.inviteSlot ? undefined : person.location,
      }]);

      if (draft && draftVersion !== undefined) {
        await update({ ...settings, planId: draft.plan._id, version: draftVersion, people: entries });
        router.push(appPath(`/plan/?id=${draft.plan._id}`));
        return;
      }

      const result = await create({
        ...settings,
        creatorName: entries[0].displayName,
        people: entries.map(({ id: _id, ...person }) => person),
        autoCompute: !hasInviteSlots,
      });
      router.push(appPath(`/plan/?id=${result.planId}&token=${result.inviteToken}&share=${result.shareToken}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the plan");
      setLoading(false);
    }
  }

  return (
    <form className="organizer-form" onSubmit={submit}>
      <div className="organizer-form__people">
        {people.map((person, index) => {
          const role = index === 0 ? "You" : `Friend ${index}`;
          const title = person.name.trim() || role;
          const nearbyLocation = people.find((candidate) =>
            candidate !== person && !candidate.inviteSlot && candidate.location,
          )?.location;
          return (
            <section key={person.key} className="person-card">
              <div className="person-card__head">
                <strong><span className="person-card__dot" aria-hidden style={{ background: PERSON_COLORS[index % PERSON_COLORS.length] }} />{title}</strong>
                {index > 0 && people.length > 2 && !person.joined && (
                  <button type="button" className="btn-text" aria-label={`Remove ${title}`}
                    onClick={() => setPeople((rows) => rows.filter((row) => row.key !== person.key))}>
                    Remove
                  </button>
                )}
              </div>

              {person.joined ? (
                <p className="form-hint">{person.hasOrigin ? "Location provided by guest" : "Waiting for guest"}</p>
              ) : (
                <>
                  <label className="person-card__name">
                    <span>{index === 0 ? "Your name" : `Friend ${index}’s name`}</span>
                    <input className="field" value={person.name} placeholder="Add an optional name"
                      maxLength={MAX_PERSON_NAME_LENGTH}
                      onChange={(event) => updatePerson(person.key, { name: event.target.value })} />
                  </label>
                  {person.inviteSlot ? (
                    <p className="form-hint">This person will add their location from the invite.</p>
                  ) : (
                    <>
                      <div className="person-card__trip">
                        <LocationPicker key={person.location?.label ?? "search"}
                          label={`Starting point for ${title}`} near={nearbyLocation}
                          value={person.location}
                          onChange={(location) => updatePerson(person.key, { location })}
                        />
                        <TripLimitsPicker label={title} value={person.tripLimits}
                          onChange={(tripLimits) => updatePerson(person.key, { tripLimits })} />
                      </div>
                      {(example || useSampleData) && <details className="organizer-form__address">
                          <summary>Bengaluru sample landmarks</summary>
                          <LandmarkPicker compact value={person.location}
                            onChange={(location) => updatePerson(person.key, { location })}
                          />
                        </details>}
                    </>
                  )}
                  {index > 0 && (
                    <label className="person-card__invite person-card__invite--inline">
                      <input type="checkbox" checked={person.inviteSlot}
                        onChange={(event) => updatePerson(person.key, { inviteSlot: event.target.checked })} />
                      Let this person add their location
                    </label>
                  )}
                </>
              )}
            </section>
          );
        })}
      </div>

      <button type="button" className="btn btn-ghost organizer-form__add" disabled={people.length >= MAX_GROUP_SIZE}
        onClick={() => setPeople((rows) => [...rows, newPerson()])}>
        + Add person
      </button>

      <details className="organizer-form__options">
        <summary>Plan options <span>Activity and time</span></summary>
        <div className="organizer-form__option-content">
          <label className="label" htmlFor="meetup-activity">Activity</label>
          <select className="field" id="meetup-activity" value={activity} onChange={(event) => setActivity(event.target.value)}>
            {ACTIVITY_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
          <div className="organizer-form__row">
            <label className="label">Meetup date
              <input className="field" name="date" type="date" defaultValue={schedule.date} />
            </label>
            <label className="label">Time (IST)
              <input className="field" name="time" type="time" defaultValue={schedule.time} />
            </label>
          </div>
          <label className="person-card__invite">
            <input type="checkbox" checked={useSampleData} onChange={(event) => setUseSampleData(event.target.checked)} />
            Use Bengaluru sample estimates
          </label>
        </div>
      </details>

      {error && <p className="form-error" role="alert">{error}</p>}
      <button type="submit" className="btn btn-primary organizer-form__submit" disabled={loading}>
        {loading ? "Saving…" : hasInviteSlots ? "Save plan" : draft ? "Save & rerun" : "Find meeting spots"}
      </button>
    </form>
  );
}
