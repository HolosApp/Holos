# The cast. Loaded by build_characters.py. Bodies, faces and outfits are original mixes of MakeHuman targets.
SKINS = {
 'mc1': 'young_caucasian_male/textures/young_lightskinned_male_diffuse.png', 'mc2': 'young_caucasian_male/textures/young_lightskinned_male_diffuse2.png',
 'ma1': 'young_asian_male/textures/young_lightskinned_male_diffuse3.png', 'mb1': 'young_african_male/textures/young_darkskinned_male_diffuse.png',
 'fc1': 'young_caucasian_female/textures/young_lightskinned_female_diffuse.png', 'fc2': 'young_caucasian_female/textures/young_lightskinned_female_diffuse2.png',
 'fa1': 'young_asian_female/textures/young_lightskinned_female_diffuse3.png', 'fb1': 'young_african_female/textures/young_darkskinned_female_diffuse.png',
 'mc3': 'old_caucasian_male/textures/old_lightskinned_male_diffuse.png', 'mb2': 'middleage_african_male/textures/middleage_darkskinned_male_diffuse.png',
 'fc3': 'old_caucasian_female/textures/old_lightskinned_female_diffuse.png', 'ma2': 'middleage_asian_male/textures/middleage_lightskinned_male_diffuse2.png',
 'fb2': 'middleage_african_female/textures/middleage_darkskinned_female_diffuse.png', 'mc4': 'middleage_caucasian_male/textures/middleage_lightskinned_male_diffuse.png',
}
C, A, B_ = 'caucasian', 'asian', 'african'
CAST = [
 # --- player avatars
 dict(id='p1', sex='male', race={C: 1}, muscle=.72, weight=.42, height=.6, skin='mc1', hair='short02', eyes='blue', face={'head/head-square': .5, 'chin/chin-width-incr': .4}),
 dict(id='p2', sex='female', race={C: .8, A: .2}, muscle=.62, weight=.42, height=0.66, skin='fc1', hair='ponytail01', eyes='green', bottom='skirt', hat='visor'),
 dict(id='p3', sex='male', race={B_: 1}, muscle=.78, weight=.42, height=.62, skin='mb1', hair='short04', eyes='brown'),
 dict(id='p4', sex='female', race={A: 1}, muscle=.6, weight=.4, height=0.72, skin='fa1', hair='bob01', eyes='brown', bottom='short', hat='band'),
 # --- the ladder
 dict(id='gary', sex='male', race={C: 1}, age=.8, muscle=.42, weight=.82, height=0.48, skin='mc3', hat='cap', hair='short02', eyes='blue', face={'stomach/stomach-pregnant-incr': .35, 'head/head-round': .6, 'nose/nose-scale-horiz-incr': .5}),
 dict(id='linda', sex='female', race={C: 1}, age=.75, muscle=.45, weight=.6, height=0.55, skin='fc3', hair='bob02', eyes='green', bottom='capri', hat='visor', face={'head/head-oval': .4}),
 dict(id='tessa', sex='female', race={C: .7, B_: .3}, muscle=.66, weight=.4, height=0.68, skin='fc2', hair='ponytail01', eyes='brown', hat='visor', shades=1, bottom='skirt', top='tank'),
 dict(id='trevor', sex='male', race={C: 1}, muscle=.55, weight=.34, height=.72, skin='mc2', hair='short01', eyes='brown', hat='band', face={'head/head-rectangular': .5, 'nose/nose-scale-vert-incr': .3}),
 dict(id='mei', sex='female', race={A: 1}, muscle=.55, weight=.36, height=0.6, skin='fa1', hair='ponytail01', eyes='brown', bottom='skirt', face={'head/head-oval': .5}),
 dict(id='cami', sex='female', race={C: .85, A: .15}, muscle=.64, weight=.42, height=0.64, skin='fc2', hair='long01', eyes='green', bottom='skirt', hat='band', face={'head/head-oval': .35}),
 dict(id='tyler', sex='male', race={C: .8, B_: .2}, muscle=.92, weight=.5, height=.68, skin='mc1', hair='short01', eyes='brownlight', hat='cap', face={'head/head-square': .9, 'chin/chin-width-incr': .7}),
 dict(id='andre', sex='male', race={B_: 1}, age=.35, muscle=.7, weight=.5, height=.66, skin='mb2', hair='afro01', eyes='brown', hat='band'),
 dict(id='priya', sex='female', race={C: .4, A: .4, B_: .2}, muscle=.6, weight=.42, height=0.66, skin='fb2', hair='braid01' if False else 'long01', eyes='brown', bottom='short', face={'nose/nose-hump-incr': .25}),
 dict(id='kenji', sex='male', race={A: 1}, age=.3, muscle=.64, weight=.4, height=.5, skin='ma2', hair='short03', eyes='brown', hat='visor', face={'head/head-diamond': .4}),
 dict(id='simone', sex='female', race={B_: 1}, muscle=.78, weight=.42, height=.68, skin='fb1', hair='ponytail01', eyes='brown', bottom='skirt', top='tank', hat='band'),
 dict(id='marco', sex='male', race={C: .9, A: .1}, muscle=.8, weight=.42, height=.6, skin='mc4', hair='short02', eyes='green', top='tank', shades=1),
 dict(id='ingrid', sex='female', race={C: 1}, muscle=.74, weight=.4, height=.78, skin='fc1', hair='long01', eyes='blue', bottom='short', hat='band', face={'head/head-rectangular': .3}),
 dict(id='dex', sex='male', race={B_: .6, C: .4}, muscle=.88, weight=.42, height=.74, skin='mb1', hair='short04', eyes='brownlight', top='tank', hat='band'),
 dict(id='yuna', sex='female', race={A: 1}, muscle=.72, weight=.38, height=0.78, skin='fa1', hair='bob01', eyes='brown', bottom='skirt', top='tank', hat='visor', shades=1),
 dict(id='walt', sex='male', race={C: 1}, age=1, muscle=.62, weight=.4, height=.5, skin='mc3', hat='cap', hair='short02', eyes='ice' if False else 'grey', bottom='shorts', face={'head/head-oval': .5}),
]
