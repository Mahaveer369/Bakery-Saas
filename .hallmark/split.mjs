import {readFileSync, writeFileSync} from 'node:fs';
const legacy=readFileSync('src/storefront.css','utf8');
const rules=legacy.slice(legacy.indexOf('.bake-menu {'),legacy.indexOf('@media (min-width: 1001px)'));
const sizes={2:'3xs',4:'2xs',8:'xs',12:'sm',16:'md',20:'ml',24:'lg',32:'lg-plus',40:'xl',64:'2xl',96:'3xl',144:'4xl'};
writeFileSync('src/storefront.css', rules.replace(/(gap|margin(?:-[\w-]+)?|padding(?:-[\w-]+)?): [^;]+/g,rule=>rule.replace(/(?<![-.\d])(\d+)px/g,(str,n)=>sizes[n]?`var(--space-${sizes[n]})`:str)).replace('repeat(4, 1fr)','repeat(4, minmax(0, 1fr))'));
const base=readFileSync('src/base.css','utf8');
writeFileSync('src/base.css',base.replace(/^\.shop :is\(input, select, textarea\):focus-visible.*\n/m,''));
