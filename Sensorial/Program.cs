using Microsoft.EntityFrameworkCore;
using Sensorial.Data;

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.
builder.Services.AddControllers();
// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();

//Swagger
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

//Conexao com o banco de dados Supabase
builder.Services.AddDbContext<AppDbContext>(options =>

    options.UseNpgsql(

        builder.Configuration.GetConnectionString("DefaultConnection")

    )

);

var app = builder.Build();

// Configure the HTTP request pipeline.
//Swagger

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseHttpsRedirection();

app.UseAuthorization();

app.MapControllers();

app.Run();