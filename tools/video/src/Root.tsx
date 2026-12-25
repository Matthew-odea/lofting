import React from 'react';
import {Composition, Still} from 'remotion';
import './fonts';
import {Film} from './Film';
import {HowTo, Thumb} from './HowToFilm';
import {HOWTO_CUTS} from './howto';
import {LAYOUTS} from './layouts';
import {PageFilmView, PageThumb} from './PageFilm';
import {PAGE_FILMS, PAGE_LAYOUT, PAGE_TOTAL} from './pages';
import {RESTYLE_LAYOUT, RESTYLE_TOTAL} from './restyle';
import {RestyleFilm, RestyleThumb} from './RestyleFilm';
import {FPS, TOTAL} from './timeline';

/** Two cuts of the demo from one scene tree: 16:9 for the site, the stores and Product Hunt; 1:1 for feeds. Then the how-to, its thumbnail and its YouTube Short, the search pages' films and thumbnails (src/pages.ts), and the restyle post's film (src/restyle.ts). */
export const Root: React.FC = () => (
  <>
    {(['16x9', '1x1'] as const).map((format) => (
      <Composition key={format} id={`Demo-${format}`} component={Film} width={LAYOUTS[format].width} height={LAYOUTS[format].height} fps={FPS} durationInFrames={TOTAL} defaultProps={{format, audio: true}} />
    ))}
    {(['16x9', '9x16'] as const).map((format) => (
      <Composition key={format} id={`HowTo-${format}`} component={HowTo} width={HOWTO_CUTS[format].layout.width} height={HOWTO_CUTS[format].layout.height} fps={FPS} durationInFrames={HOWTO_CUTS[format].total} defaultProps={{audio: true, format}} />
    ))}
    <Still id="HowTo-thumb" component={Thumb} width={1280} height={720} />
    {Object.keys(PAGE_FILMS).map((slug) => (
      <React.Fragment key={slug}>
        <Composition id={`Page-${slug}`} component={PageFilmView} width={PAGE_LAYOUT.width} height={PAGE_LAYOUT.height} fps={FPS} durationInFrames={PAGE_TOTAL} defaultProps={{slug, audio: true}} />
        <Still id={`Page-${slug}-thumb`} component={PageThumb} width={1280} height={720} defaultProps={{slug}} />
      </React.Fragment>
    ))}
    <Composition id="Restyle" component={RestyleFilm} width={RESTYLE_LAYOUT.width} height={RESTYLE_LAYOUT.height} fps={FPS} durationInFrames={RESTYLE_TOTAL} defaultProps={{audio: true}} />
    <Still id="Restyle-thumb" component={RestyleThumb} width={1280} height={720} />
  </>
);
