"use client";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/backlog-store";
import { supabase } from "@/lib/supabase";
import { buildMonthlyRecap, type RecapItem } from "@/lib/monthly-recap";
import { loadMonthlyRecap } from "@/lib/monthly-recap-data";
import { currentRecapMonth, recapLabel, validRecapMonth } from "@/lib/recap-month";
import { RecapShareCard } from "@/components/RecapShareCard";
import { PlaytimeSection } from "@/components/Playtime";
import { formatMinutes } from "@/lib/diary";
import { buildPlaytime } from "@/lib/playtime";
import { loadMonthPlaytime } from "@/lib/playtime-data";
import { PosterTile } from "@/components/friends/parts";
import { Notice } from "@/components/ui/Feedback";
import { ListRow, SectionHeading } from "@/components/ui/List";
import { PageHeader, useIsDesktop } from "@/components/ui/PageHeader";

type Played = Awaited<ReturnType<typeof loadMonthPlaytime>>;
const NOTHING: Played = {entries:[],items:[],steam:[]};
const labels = {game:"Games",movie:"Films",series:"Series",anime:"Anime"};
function MonthContent({userId,month}:{userId:string;month:string}) {
  const [state,setState]=useState<{items:RecapItem[];played:Played;loading:boolean;error:boolean}>({items:[],played:NOTHING,loading:true,error:false});
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let alive=true;
    Promise.all([loadMonthlyRecap(supabase,userId,month),loadMonthPlaytime(supabase,userId,month)]).then(([items,played])=>{if(alive)setState({items,played,loading:false,error:false});}).catch(()=>{if(alive)setState({items:[],played:NOTHING,loading:false,error:true});});
    return()=>{alive=false;};
  },[userId,month,attempt]);
  if(state.loading)return <Loading/>;
  if(state.error)return <Notice kind="error" action={<button type="button" onClick={()=>{setState({items:[],played:NOTHING,loading:true,error:false});setAttempt(n=>n+1);}} className="btn">Retry</button>}>Your recap couldn’t load. Check your connection and try again.</Notice>;
  const recap=buildMonthlyRecap(state.items,month), safe=buildMonthlyRecap(state.items,month,true);
  const {entries,items:games,steam}=state.played;
  const playtime=buildPlaytime(month,entries,games,steam), safePlay=buildPlaytime(month,entries,games,steam,true);
  // Logged time only: Steam's all-time hours aren't this month's.
  const extra=safePlay.games.length?[`${formatMinutes(safePlay.minutes)} played across ${safePlay.games.length} ${safePlay.games.length===1?"game":"games"}`,`Most played: ${safePlay.games[0].title}`]:[];
  const card={extra,month:recapLabel(month),count:safe.completed.length,countLabel:safe.completed.length===1?"title finished":"titles finished",detail:Object.entries(safe.byType).filter(([,count])=>count).map(([type,count])=>`${count} ${count===1&&type!=="series"?labels[type as keyof typeof labels].toLowerCase().replace(/s$/,""):labels[type as keyof typeof labels].toLowerCase()}`).join(" · ")||"No non-private completions recorded",highlights:safe.highlights.map(item=>({title:item.title,detail:`${labels[item.media_type]}${item.rating!=null?` · ${item.rating}/5`:""}${item.is_favorite?" · Favourite":""}`}))};
  return (
    <div className="grid items-start gap-7 lg:gap-8 lg:@min-[40rem]:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0 space-y-7 lg:space-y-9">
        <section>
          <h2 className="type-title text-ink">
            {recap.completed.length ? `${recap.completed.length} ${recap.completed.length === 1 ? "title" : "titles"}, finished.` : "A quieter month."}
          </h2>
          <p className="type-secondary mt-1">
            {recap.average !== null ? `Average rating ${recap.average.toFixed(1)}/5 across scored completions.` : "No scored completions in this month."}
          </p>
          {/* Two across once large text leaves four cells narrower than their words. */}
          <div className="@container mt-4">
            <dl className="grid grid-cols-4 @max-[17.5rem]:grid-cols-2 overflow-hidden rounded-group bg-group">
              {Object.entries(recap.byType).map(([type, count]) => (
                <div key={type} className="border-line p-4 not-first:border-l-[0.5px] @max-[17.5rem]:nth-3:border-l-0 @max-[17.5rem]:nth-[n+3]:border-t-[0.5px] max-sm:px-3">
                  <dt className="type-footnote">{labels[type as keyof typeof labels]}</dt>
                  <dd className="text-[1.375rem] font-bold leading-7 tabular-nums text-ink">{count}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section>
          <SectionHeading>The highlights</SectionHeading>
          {recap.highlights.length ? (
            <ol tabIndex={0} aria-label="The highlights" className="shelf [--shelf-w:8.25rem] lg:[--shelf-w:11rem]">
              {recap.highlights.map((item) => (
                <li key={item.id}>
                  <PosterTile title={item.title} coverUrl={item.cover_url} sizes="(min-width: 1024px) 176px, 132px">
                    {item.rating !== null ? `${item.rating}/5` : "Not rated"}{item.is_favorite ? " · Favourite" : ""}{item.is_private ? " · Private" : ""}
                  </PosterTile>
                </li>
              ))}
            </ol>
          ) : (
            <p className="type-secondary">Finish a title to start a recap, or choose another month.</p>
          )}
        </section>

        <PlaytimeSection playtime={playtime} period={recapLabel(month)} />

        {recap.completed.length > 0 && (
          <section>
            <SectionHeading>Everything you finished</SectionHeading>
            <ul className="list-group">
              {recap.completed.map((item) => (
                <li key={item.id}>
                  <ListRow
                    title={<span className="line-clamp-2 whitespace-normal">{item.title}</span>}
                    detail={`${labels[item.media_type]}${item.is_private ? " · Private" : ""}`}
                    trailing={
                      <time className="type-secondary tabular-nums" dateTime={item.completed_at!}>
                        {new Date(item.completed_at!).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" })}
                      </time>
                    }
                  />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <div className="min-w-0 lg:@min-[40rem]:sticky lg:@min-[40rem]:top-6 lg:@min-[40rem]:row-span-2">
        <RecapShareCard variant="backlog" data={card} />
      </div>

      <p className="type-footnote">
        Based on currently completed titles and recorded completion dates, grouped in UTC. Titles without a completion date aren’t counted. Time played comes from your diary, including sessions synced from Steam. Scores and favourites reflect your current library, so recaps may change as you edit it.
      </p>
    </div>
  );
}

function Loading() {
  return (
    <div role="status">
      <span className="sr-only">Loading your month…</span>
      <div aria-hidden className="motion-safe:animate-pulse lg:pr-80">
        <div className="h-8 w-52 rounded bg-fill" />
        <div className="mt-2 h-4 w-64 rounded bg-fill" />
        <div className="mt-4 h-20 rounded-group bg-fill" />
        <div className="mt-8 h-6 w-36 rounded bg-fill" />
        <div className="shelf mt-3 overflow-hidden [--shelf-w:8.25rem] lg:[--shelf-w:11rem]">
          {[0, 1, 2].map((n) => <div key={n} className="aspect-[2/3] rounded-poster bg-fill" />)}
        </div>
      </div>
    </div>
  );
}

export default function MonthlyRecapPage() {
  const { session } = useAuth();
  const desktop = useIsDesktop();
  const [month, setMonth] = useState(() => currentRecapMonth());
  const monthField = (
    <input
      type="month"
      aria-label="Recap month"
      min="2000-01"
      max={currentRecapMonth()}
      value={month}
      onChange={(e) => setMonth(validRecapMonth(e.target.value))}
      className="value-field max-lg:px-2"
    />
  );
  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title="Your month, in review"
        subtitle="The stories you finished. The ones that stayed with you."
        back={{ label: "Back to Up Next", href: "/" }}
        actions={desktop && monthField}
      />
      <div className="flex min-h-11 items-center flex-wrap justify-between gap-x-3 gap-y-2 lg:min-h-0">
        <p className="text-subhead font-semibold text-ink"><span className="whitespace-nowrap">{recapLabel(month)}</span>{month === currentRecapMonth() && <> <span className="whitespace-nowrap">· So far</span></>}</p>
        {!desktop && monthField}
      </div>
      <div className="@container">
        {session && <MonthContent key={session.user.id + month} userId={session.user.id} month={month} />}
      </div>
    </div>
  );
}
