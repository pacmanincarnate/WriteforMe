/**
 * @module views/relationships/RelationshipFace
 * A character's portrait, or their initial until there is one.
 */

import type { RelationshipPickerProps, RelationshipsCastMember } from './relationshipsTypes';

export function RelationshipFace({
    member,
    portraits
}: {
    member: RelationshipsCastMember;
    portraits: RelationshipPickerProps['portraits'];
}) {
    const portrait = member.id ? portraits?.[member.id] : null;
    return (
        <span
            aria-hidden="true"
            className="w-9 h-9 rounded-lg overflow-hidden bg-gold-tint border border-gold-edge flex items-center justify-center text-gold-ink font-serif font-bold shrink-0"
        >
            {portrait ? (
                <img src={portrait} alt="" className="w-full h-full object-cover" />
            ) : (
                member.name.charAt(0).toUpperCase()
            )}
        </span>
    );
}
