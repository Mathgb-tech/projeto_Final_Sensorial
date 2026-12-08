namespace Sensorial.Importer;

public static class CategoriasOsm
{
    private static readonly string[] Prioridade = ["healthcare", "amenity", "tourism", "leisure", "shop", "place"];

    public static (string Categoria, string? Tag) Mapear(Func<string, string?> lerTag)
    {
        string? primeiraTag = null;
        foreach (var chave in Prioridade)
        {
            var valor = lerTag(chave)?.Trim().ToLowerInvariant();
            if (string.IsNullOrEmpty(valor) || valor is "no" or "none")
                continue;

            var tag = $"{chave}={valor}";
            primeiraTag ??= tag;
            var categoria = (chave, valor) switch
            {
                ("healthcare", _) => "Saúde",
                ("amenity", "restaurant" or "fast_food" or "cafe" or "bar" or "pub" or "food_court" or "ice_cream" or "biergarten") => "Alimentação",
                ("amenity", "hospital" or "clinic" or "pharmacy" or "doctors" or "dentist" or "health_post" or "veterinary") => "Saúde",
                ("amenity", "school" or "college" or "university" or "kindergarten" or "driving_school" or "language_school" or "music_school") => "Educação",
                ("amenity", "library" or "theatre" or "cinema" or "arts_centre" or "community_centre") => "Cultura",
                ("amenity", "marketplace" or "bank" or "fuel" or "car_rental") => "Comércio",
                ("tourism", "hotel" or "hostel" or "guest_house" or "motel" or "apartment" or "chalet" or "resort" or "camp_site" or "caravan_site") => "Hospedagem",
                ("tourism", "museum" or "gallery" or "artwork") => "Cultura",
                ("tourism", "attraction" or "theme_park" or "zoo" or "viewpoint" or "picnic_site" or "aquarium") => "Lazer",
                ("leisure", _) => "Lazer",
                ("shop", "bakery" or "pastry" or "confectionery" or "coffee" or "ice_cream") => "Alimentação",
                ("shop", "chemist" or "medical_supply" or "optician" or "hearing_aids") => "Saúde",
                ("shop", _) => "Comércio",
                ("place", "square") => "Lazer",
                _ => null
            };
            if (categoria is not null)
                return (categoria, tag);
        }

        return ("Outros", primeiraTag);
    }
}
