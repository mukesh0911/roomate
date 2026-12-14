import { useId } from 'react';

function Cup({ color, skin }: { color: string; skin: string }) {
  return (
    <g transform="rotate(10 278 241)">
      <path
        fill={color}
        d="M258 220v11q-28-9-25 12 3 16 27 11l2 10q25 9 42-1l4-43Zm0 19 1 7q-15 4-17-4-1-5 16-3Z"
        fillRule="evenodd"
      />
      <path fill="none" d="M260 227q23 4 45 0" />
      <path
        fill={skin}
        d="M244 262q-6-17 5-28 6-8 22-7 7 4-4 10 17-3 13 6 6 4-1 10 4 9-12 16"
      />
      <path fill="none" d="M269 237l-10 4m21 2-17 6m16 4-13 4" />
    </g>
  );
}

export default function TeaBreak({
  night,
  agreement,
}: {
  night: boolean;
  agreement: string | null;
}) {
  const id = useId();
  const ink = '#242337',
    gold = '#ffbe3c',
    coral = '#ff623e',
    paper = '#fffaf0',
    skin = '#e89361',
    brown = '#ae573c';
  return (
    <svg
      className="nm-tea"
      viewBox="0 0 620 470"
      role="img"
      aria-label={`Two flatmates sharing tea by a window at ${night ? 'night' : 'sunrise'}`}
      fill={ink}
      stroke={ink}
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <clipPath id={id}>
          <path d="M131 324V194a179 179 0 0 1 358 0v130Z" />
        </clipPath>
        <pattern
          id={id + '-stripe'}
          width="20"
          height="20"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-10)"
        >
          <path stroke="none" fill="#4054bf" d="M0 0h20v20H0z" />
          <path stroke={paper} strokeWidth="3" d="M0 4h20" />
        </pattern>
      </defs>
      <g clipPath={`url(#${id})`} stroke="none">
        <path className="nm-sky" d="M120 0h380v330H120z" />
        <g className="nm-sunrise">
          <path fill={gold} d="M342 95a32 32 0 1 1-64 0 32 32 0 1 1 64 0" />
          <path
            d="M252 88l-13 -3m22-16-10-7m26-8-6-12m38 2V32m33 22 8-12m8 28 13-8m-4 29 14-1"
            stroke="#ee713b"
            strokeWidth="3"
          />
          <path
            fill="#fff"
            d="M326 114q7-10 21-8c1-18 26-25 35-7 10-2 18 3 21 13zM219 108q4-12 21-12 11-12 21 2 17 1 21 10z"
          />
          <path
            fill="none"
            stroke={ink}
            d="M234 57q9-1 13 6 1-9 10-12m110 27q8-1 12 5 0-8 10-11"
          />
        </g>
        <g className="nm-moonrise" fill="#ffdb79">
          <path d="M313 54a38 38 0 1 0 37 56c-34 11-58-32-37-56" />
          <path d="M260 77q0 12 9 13-9 1-9 13-2-12-10-13 8-1 10-13m98-28q1 12 10 13-9 0-10 13-1-13-10-13 9-1 10-13m17 52 3 8 7 3-7 2-3 9-2-9-8-2 8-3zM292 30l4 6-4 6-4-6zM242 120l3 4-3 4-3-4z" />
        </g>
        <path
          className="nm-city"
          d="M126 267V142h102v28h18v-31h28v50h15v-22h24v14h14v-45h23v-10h8v10h12v26h23v-10h105v161H126z"
        />
        <path
          className="nm-windows"
          d="M252 149h6v10h-6zm12 0h5v10h-5zm-12 19h6v10h-6zm43 6h6v9h-6zm40-30h8v12h-8zm16 0h8v12h-8zm0 20h8v11h-8zm-16 20h8v11h-8z"
        />
        <path d="M97 270q80-90 178-56t192-21l10 130H100" fill="var(--hills)" />
        <path
          stroke={paper}
          strokeWidth="8"
          d="M222 30v235M398 30v235M110 236h420"
        />
      </g>
      <path
        fill="none"
        strokeWidth="1.6"
        d="M123 265v-71a187 187 0 0 1 374 0v71"
      />
      {/* Left flatmate, hair tied up */}
      <path d="M143 97c-30 7-53-11-47-32q-6-26 23-30c25-21 64 5 48 36 45-8 69 21 56 51l-40 53c-36 31-82-3-72-44q4-29 32-34Z" />
      <path
        fill="none"
        d="M98 82C72 45 131 5 154 38m8 51c29-27 7-49-6-50m-45 119q-22-34 13-56"
      />
      <path stroke={gold} strokeWidth="6" d="M136 92q12-11 29-12" />
      <path
        fill="none"
        stroke="#767386"
        strokeWidth="1.5"
        d="M109 69q0-22 22-28m-8 37q-8-15 12-31m-15 87q10-29 35-32"
      />
      <path
        fill={skin}
        d="M144 205q16-15 12-50c-26-11-5-35 8-20q24-5 33-35 20 2 22 32l10 14q2 5-10 6-3 28-30 24l-3 32-26 26z"
      />
      <path d="M189 175q-15-3-21-13 6 16 19 23z" stroke="none" />
      <path
        fill="none"
        d="M151 141q6-3 8 6m40-24q7-6 14-2m-11 14q4-6 10-2m-11 20q5 9 14 5"
      />
      <path stroke={coral} strokeWidth="5" d="M190 145l6-1" />
      <path
        d="M157 153a8 10 0 1 1-6 0"
        fill="none"
        stroke={gold}
        strokeWidth="4"
      />
      <path
        fill={coral}
        d="M60 367q-1-62 22-133 12-36 61-45 14 27 44 8 37 12 40 77l4 87Z"
      />
      <path fill="none" d="M137 192q17 35 57 10m-9 4q22 31 22 70" />
      <path
        fill={gold}
        d="M135 194q3 28 32 37l13-18q-29 5-45-19Zm47 18 12 13 4-22z"
      />
      {/* Right flatmate, loose curls and round spectacles */}
      <path d="M391 105q-4-33 30-35 11-25 43-11 33-14 52 19 30 1 32 39 32 18 12 51 26 19 10 48 22 30-4 56L441 204l-19-69q-24 0-31-30Z" />
      <path
        fill="none"
        stroke="#777489"
        strokeWidth="1.7"
        d="M496 88q32 10 22 41c-5 26 34 23 21 55m-58-98q28 12 19 43c-9 31 38 30 20 60m10-87q10 10 6 29"
      />
      <path
        fill={brown}
        d="M474 191q-19-14-15-48c23-11 7-34-7-20-24-6-21-27-41-29q-13 10-13 36l-11 14q-2 5 10 6 2 25 30 20l-3 37 34 25z"
      />
      <path d="M427 169q13-2 19-12-4 15-20 22z" stroke="none" />
      <path
        fill="none"
        d="M461 128q-6 0-7 6m-39-20q-6-4-13 0m13 19q-6-6-11-1m11 18q-6 9-14 6M424 128l28-5"
      />
      <path
        d="M394 131a15 15 0 1 0 30 0 15 15 0 1 0-30 0m0-4q-14-8-10 10 2 7 7 3"
        fill="none"
        strokeWidth="3"
      />
      <path fill={gold} d="M455 140l6 6-7 12-5-13z" />
      <path
        fill={`url(#${id}-stripe)`}
        d="M387 358q10-36-4-93-7-59 43-78 21 12 39-7 77 9 88 82l16 99Z"
      />
      <path fill={gold} d="M423 187q20 13 42-9l10 5q-27 34-60 10Z" />
      {/* Table and cups */}
      <path
        fill="#ffdda6"
        d="M42 364c9-50 524-68 549 0l-5 20c-39 42-481 51-542-1Z"
      />
      <path fill={paper} d="M42 364c-6-55 545-63 549 0 2 48-546 48-549 0Z" />
      <path
        stroke="none"
        fill="#eadbc5"
        d="M92 345q52-30 166-6l116 4q136-26 158 3t-151 21l-108-4q-210 22-181-18Z"
      />
      <g fill={brown}>
        <path d="M492 293q-25 9-64 16l-45-62-25 13q14 95 48 96 84-2 119-28Z" />
        <path fill="#4054bf" d="M481 238q15 29 0 56l-29 10 19 44q105-1 79-98" />
      </g>
      <path
        fill={skin}
        d="M121 295q58-2 86 9l49-60 19 21q-20 84-52 88l-93-15Z"
      />
      <path fill={coral} d="M111 247q-3 28 8 38l51 7-9 61q-111 1-94-66" />
      <path fill="none" d="M158 292l-8 59m313-48 18 42m-275-40 9 7m213-2-8 7" />
      <path
        fill="none"
        stroke={gold}
        strokeWidth="6"
        d="M231 277l30 20m99-21 30-16"
      />
      <Cup color={gold} skin={skin} />
      <g transform="translate(625 -5) scale(-1 1)">
        <Cup color="#8dc8b1" skin={brown} />
      </g>
      {agreement ? (
        <path
          key={agreement}
          className="nm-clink"
          stroke={night ? gold : coral}
          strokeWidth="5"
          fill="none"
          d="M310 207v-19m-11 20-11-14m35 13 10-15"
        />
      ) : (
        <path
          fill="none"
          stroke={night ? paper : '#a66344'}
          d="M280 205c8-9-9-12 0-24m64 21c-8-8 8-13 1-23"
        />
      )}
      <path
        stroke="none"
        fill={coral}
        d="M46 149q1 19 18 23-16 2-18 23-2-21-19-23 16-4 19-23M73 128q0 11 11 13-10 2-11 15-2-14-12-15 11-2 12-13"
      />
      <path
        stroke="none"
        fill={gold}
        d="M587 85q0 18 15 21-14 3-15 22-3-19-17-22 16-4 17-21"
      />
    </svg>
  );
}
